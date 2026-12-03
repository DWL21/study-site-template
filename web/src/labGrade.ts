import type { Lab, LabCheck, LabTest } from "./data/labTypes";

/** 실행기 응답 */
export type RunCase = { stdout: string; stderr: string; exit: number | null; signal: number | null; ms: number; timeout: boolean; files: string[] };
export type RunResult = { compile: { ok: boolean; output: string }; cases: RunCase[]; totalMs?: number };

/** 줄 끝 공백과 마지막 빈 줄을 무시 */
export const norm = (s: string) => s.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, "")).join("\n").replace(/\n+$/, "");

export function checkOutput(c: LabCheck, out: string): boolean {
  const o = norm(out);
  switch (c.kind) {
    case "exact": return o === norm(c.out);
    case "sorted": return o.split("\n").sort().join("\n") === norm(c.out).split("\n").sort().join("\n");
    case "contains": return c.out.every((x) => out.includes(x));
    case "regex": return new RegExp(c.out).test(out);
  }
}

export type Verdict = { ok: boolean; reason: string };

export function judge(t: LabTest, r: RunCase): Verdict {
  if (r.timeout) return { ok: false, reason: "시간 초과 (무한 대기·무한 루프? pipe 끝을 안 닫았는지 확인)" };
  if (r.signal) return { ok: false, reason: `시그널 ${r.signal}${SIG[r.signal] ? ` (${SIG[r.signal]})` : ""} 로 종료` };
  const want = t.exit ?? 0;
  if (r.exit !== want) return { ok: false, reason: `종료 코드 ${r.exit} (기대 ${want})` };
  if (t.files) for (const f of t.files) if (!r.files.includes(f)) return { ok: false, reason: `${f} 파일이 만들어지지 않음` };
  if (!checkOutput(t.check, r.stdout)) return { ok: false, reason: "출력이 다름" };
  return { ok: true, reason: "통과" };
}

export const SIG: Record<number, string> = { 2: "SIGINT", 6: "SIGABRT", 8: "SIGFPE", 9: "SIGKILL", 11: "SIGSEGV", 13: "SIGPIPE", 15: "SIGTERM" };

/** 실행기에 보낼 요청 */
export function runRequest(lab: Lab, files: Record<string, string>, cases: { stdin?: string; args?: string[] }[]) {
  return { files, cases: cases.map((c) => ({ stdin: c.stdin ?? "", args: c.args ?? [] })), timeout: lab.timeout ?? 3 };
}

/** 기대 출력을 사람이 읽기 좋게 */
export function expectText(c: LabCheck) {
  switch (c.kind) {
    case "exact": return c.out;
    case "sorted": return `${c.out}\n(줄 순서 무관)`;
    case "contains": return `다음을 포함: ${c.out.join(", ")}`;
    case "regex": return `정규식 /${c.out}/`;
  }
}
