/*
 * 실습 드릴: 재생목록(lq) 맨 앞 문제를 풀고 제출하면 곧바로 다음 문제로 넘어가고,
 * 실행·Codex 채점은 백그라운드에서 돈다. 끝나면 기록(lh)에 결과가 돌아오고,
 * 모르는 개념을 겨냥한 문제(따라하기·AI 문제)가 재생목록 앞쪽에 들어간다.
 * 재생목록은 사용자가 순서 바꾸기·삭제·추가할 수 있다.
 */
import { getCodexModel } from "../codexModel";
import { LAB_BY_ID, LABS } from "../data/labs";
import type { LabFile, LabTest } from "../data/labTypes";
import { FOLLOW_BY_ID, FOLLOWS } from "../data/follow";
import { judge, norm, SIG, type RunResult } from "../labGrade";
import { runOnServer, starter as labStarter, submit as labSubmit } from "../lab";
import type { LHItem, LQItem } from "../merge";
import { addXp, getState, update } from "../progress";
import { apiBase, authHeader } from "../sync";
import { LS } from "../site";
import { CONCEPTS, FOLLOW_CONCEPT, LAB_CONCEPT, type DrillGrade, type GenTask } from "./concepts";

export type View = {
  id: string;
  item: LQItem;
  title: string;
  statement: string;
  lang: "c" | "sh";
  starter: string;
  files: LabFile[];
  tests: LabTest[];
  timeout: number;
};

export function view(id: string, item: LQItem): View | null {
  if (item.kind === "lab") {
    const l = item.ref ? LAB_BY_ID[item.ref] : undefined;
    if (!l) return null;
    return { id, item, title: l.title, statement: l.statement, lang: l.lang === "sh" ? "sh" : "c", starter: labStarter(l), files: l.files.slice(1), tests: l.tests, timeout: l.timeout ?? 3 };
  }
  if (item.kind === "follow") {
    const f = item.ref ? FOLLOW_BY_ID[item.ref] : undefined;
    if (!f) return null;
    return { id, item, title: `따라하기: ${f.title}`, statement: f.intro, lang: f.lang === "sh" ? "sh" : "c", starter: "", files: [], tests: [], timeout: 3 };
  }
  const t = item.task;
  if (!t) return null;
  const tests: LabTest[] = [{ name: "실행", stdin: t.stdin, args: t.args, check: t.expect ? { kind: "exact", out: t.expect } : { kind: "regex", out: "[\\s\\S]*" } }];
  return { id, item, title: t.title, statement: t.statement, lang: t.lang, starter: t.starter, files: [], tests, timeout: 3 };
}

export const titleOf = (it: { kind: string; ref?: string; task?: GenTask }) =>
  it.kind === "lab" ? LAB_BY_ID[it.ref || ""]?.title || it.ref || "" : it.kind === "follow" ? `따라하기: ${FOLLOW_BY_ID[it.ref || ""]?.title || ""}` : it.task?.title || "AI 문제";

/* ───────── 재생목록 ───────── */

export const queue = (s = getState()) => Object.entries(s.lq).sort((a, b) => a[1].ord - b[1].ord);
const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function enqueue(items: Omit<LQItem, "ord" | "at">[], where: "front" | "next" | "back" = "back") {
  update((s) => {
    const q = queue(s);
    const now = Date.now();
    if (where === "back") {
      let o = q.length ? q[q.length - 1][1].ord : 0;
      for (const it of items) s.lq[newId()] = { ...it, ord: ++o, at: now };
      return;
    }
    // front: 맨 앞(지금 풀 문제), next: 지금 문제 바로 뒤
    const lo = where === "front" ? (q[0]?.[1].ord ?? 1) - items.length - 1 : q[0]?.[1].ord ?? 0;
    const hi = where === "front" ? lo + items.length + 1 : q[1]?.[1].ord ?? lo + items.length + 1;
    items.forEach((it, i) => {
      s.lq[newId()] = { ...it, ord: lo + ((hi - lo) * (i + 1)) / (items.length + 1), at: now };
    });
  });
}

/** 드래그로 index 위치로 옮기기 */
export function moveTo(id: string, index: number) {
  update((s) => {
    const q = queue(s).filter(([k]) => k !== id);
    const it = s.lq[id];
    if (!it) return;
    q.splice(Math.max(0, Math.min(index, q.length)), 0, [id, it]);
    q.forEach(([k], i) => { s.lq[k] = { ...s.lq[k], ord: i + 1 }; });
  });
}
export const remove = (id: string) => update((s) => { delete s.lq[id]; });
export function playNow(id: string) { moveTo(id, 0); }
export function clearQueue() { update((s) => { for (const k of Object.keys(s.lq)) delete s.lq[k]; }); }

/** 개념 숙련도 (0~1, 기록 없으면 0.5) */
export const masteryOf = (c: string, s = getState()) => s.lm[c]?.m ?? 0.5;
export const weakConcepts = (s = getState()) =>
  Object.entries(s.lm).filter(([, v]) => v.n >= 1 && v.m < 0.6).sort((a, b) => a[1].m - b[1].m).map(([k]) => k);

/** 비었으면 약한 개념 순으로 아직 못 푼 실습 3개를 채운다 */
export function seed(n = 3, onlyIfEmpty = false) {
  const s = getState();
  if (onlyIfEmpty && Object.keys(s.lq).length) return;
  const queued = new Set(Object.values(s.lq).map((x) => x.ref));
  const pool = LABS.filter((l) => !s.labs[l.id]?.passed && !queued.has(l.id))
    .map((l) => ({ l, m: masteryOf(LAB_CONCEPT[l.id] || "", s) }))
    .sort((a, b) => a.m - b.m || a.l.level - b.l.level);
  const pick = (pool.length ? pool : LABS.map((l) => ({ l, m: 0 }))).slice(0, n);
  enqueue(pick.map(({ l }) => ({ kind: "lab", ref: l.id, concept: LAB_CONCEPT[l.id] || "", why: "추천" })));
}

/** 문제 은행(직접 추가용) */
export const LIBRARY = [
  ...FOLLOWS.map((f) => ({ kind: "follow" as const, ref: f.id, concept: FOLLOW_CONCEPT[f.id] || "", title: `따라하기: ${f.title}` })),
  ...LABS.map((l) => ({ kind: "lab" as const, ref: l.id, concept: LAB_CONCEPT[l.id] || "", title: l.title })),
];

/* ───────── 제출 → 백그라운드 채점 ───────── */

type Listener = (hid: string, h: LHItem) => void;
const listeners = new Set<Listener>();
export const onGraded = (f: Listener) => (listeners.add(f), () => { listeners.delete(f); });
const jobs = new Set<string>();
export const isRunning = (hid: string) => jobs.has(hid);

const draftKey = (id: string) => `${LS}ld.${id}`;
export function loadDraft(v: View) {
  try { return localStorage.getItem(draftKey(v.id)) ?? v.starter; } catch { return v.starter; }
}
export function saveDraft(id: string, code: string) {
  try { localStorage.setItem(draftKey(id), code); } catch { /* noop */ }
}
const dropDraft = (id: string) => { try { localStorage.removeItem(draftKey(id)); } catch { /* noop */ } };

/** 실행만 (제출 아님) */
export async function runOnly(v: View, code: string, stdin: string, args: string[]) {
  const files: Record<string, string> = {};
  for (const f of v.files) files[f.name] = f.content;
  files[v.lang === "sh" ? "main.sh" : "main.c"] = code;
  return runOnServer({ files, cases: [{ stdin, args }], timeout: v.timeout });
}

function summarize(v: View, r: RunResult, verdicts: { ok: boolean; reason: string }[]) {
  if (!r.compile.ok) return `컴파일 실패:\n${r.compile.output.slice(0, 2000)}`;
  return r.cases.map((c, i) => {
    const t = v.tests[i];
    const exp = t?.check.kind === "exact" ? t.check.out : t?.check.kind === "sorted" ? `${t.check.out} (줄 순서 무관)` : "";
    return [
      `케이스 ${i + 1}${t?.name ? ` (${t.name})` : ""}: args=${JSON.stringify(t?.args ?? [])} stdin=${JSON.stringify((t?.stdin ?? "").slice(0, 200))}`,
      `stdout:\n${c.stdout.slice(0, 800)}`,
      c.stderr ? `stderr:\n${c.stderr.slice(0, 400)}` : "",
      `exit=${c.exit}${c.signal ? ` signal=${c.signal}(${SIG[c.signal] || ""})` : ""}${c.timeout ? " 시간초과" : ""}`,
      exp ? `기대 출력:\n${exp.slice(0, 600)}` : "",
      `판정: ${verdicts[i]?.ok ? "통과" : verdicts[i]?.reason || "?"}`,
    ].filter(Boolean).join("\n");
  }).join("\n\n");
}

/** 제출: 재생목록에서 빼고 기록에 '채점 중'으로 넣은 뒤 바로 돌아온다 */
export function submitDrill(v: View, code: string): string {
  const hid = `h${Date.now().toString(36)}`;
  update((s) => {
    delete s.lq[v.id];
    s.lh[hid] = { title: v.title, kind: v.item.kind, ref: v.item.ref, task: v.item.task, concept: v.item.concept, code, at: Date.now(), status: "grading" };
    // 기록은 최근 40개만
    const keys = Object.entries(s.lh).sort((a, b) => b[1].at - a[1].at).slice(40).map(([k]) => k);
    for (const k of keys) delete s.lh[k];
  });
  dropDraft(v.id);
  void grade(hid, v);
  return hid;
}

/** 실패한 채점 다시 */
export function regrade(hid: string) {
  const h = getState().lh[hid];
  if (!h || jobs.has(hid)) return;
  const v = view(hid, { ord: 0, kind: h.kind, ref: h.ref, task: h.task, concept: h.concept, at: h.at });
  if (!v) return;
  update((s) => { s.lh[hid] = { ...s.lh[hid], status: "grading", err: undefined }; });
  void grade(hid, v);
}

async function grade(hid: string, v: View) {
  jobs.add(hid);
  const code = getState().lh[hid]?.code ?? "";
  const set = (patch: Partial<LHItem>) => update((s) => { if (s.lh[hid]) s.lh[hid] = { ...s.lh[hid], ...patch }; });
  try {
    // 1) 실행·테스트 (기존 실습은 실습 기록에도 반영)
    let r: RunResult, verdicts: { ok: boolean; reason: string }[];
    const lab = v.item.kind === "lab" && v.item.ref ? LAB_BY_ID[v.item.ref] : null;
    if (lab) {
      ({ result: r, verdicts } = await labSubmit(lab, code));
    } else {
      const files: Record<string, string> = {};
      files[v.lang === "sh" ? "main.sh" : "main.c"] = code;
      r = await runOnServer({ files, cases: v.tests.map((t) => ({ stdin: t.stdin ?? "", args: t.args ?? [] })), timeout: v.timeout });
      verdicts = r.compile.ok
        ? v.tests.map((t, i) => (v.item.task?.expect ? judge(t, r.cases[i]) : { ok: !r.cases[i]?.timeout && !r.cases[i]?.signal, reason: "기대 출력 없음(채점은 Codex)" }))
        : v.tests.map(() => ({ ok: false, reason: "컴파일 실패" }));
    }
    const passN = verdicts.filter((x) => x.ok).length;
    const run = summarize(v, r, verdicts);
    set({ tests: r.compile.ok ? `${passN}/${verdicts.length}` : "컴파일 실패", run });

    // 2) Codex 채점·진단·다음 문제
    const s0 = getState();
    const recent = Object.values(s0.lh).sort((a, b) => b.at - a.at).slice(0, 10).map((h) => h.title);
    const res = await fetch(`${apiBase}/drill`, {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ task: { title: v.title, statement: v.statement, concept: v.item.concept, lang: v.lang }, code, run, weak: weakConcepts(s0), recent, codexModel: getCodexModel() }),
    });
    if (!res.ok) throw new Error(res.status === 429 ? "Codex 가 바빠요" : `채점 실패 (${res.status})`);
    const { grade: g } = (await res.json()) as { grade: DrillGrade };

    // 3) 기록·숙련도·재생목록 반영
    const add: Omit<LQItem, "ord" | "at">[] = [];
    const s1 = getState();
    const queuedRefs = new Set(Object.values(s1.lq).map((x) => x.ref).filter(Boolean));
    for (const c of g.weak) {
      // 그 개념의 따라하기를 아직 1단계도 안 했으면 먼저 따라 쳐 보기
      const fid = Object.keys(FOLLOW_CONCEPT).find((k) => FOLLOW_CONCEPT[k] === c);
      if (fid && !(s1.follow[fid]?.lv) && !queuedRefs.has(fid)) add.push({ kind: "follow", ref: fid, concept: c, why: `${CONCEPTS[c]} — 먼저 따라 쳐 보기` });
    }
    for (const t of g.next) add.push({ kind: "gen", task: t, concept: t.concept || g.weak[0] || v.item.concept, why: g.weak.length ? `AI 보강 · ${g.weak.map((c) => CONCEPTS[c]).join(", ")}` : "AI 다음 단계" });
    if (!g.next.length && g.weak.length) {
      const lab2 = LABS.find((l) => LAB_CONCEPT[l.id] === g.weak[0] && !s1.labs[l.id]?.passed && !queuedRefs.has(l.id) && l.id !== v.item.ref);
      if (lab2) add.push({ kind: "lab", ref: lab2.id, concept: g.weak[0], why: `${CONCEPTS[g.weak[0]]} 보강` });
    }
    if (add.length) enqueue(add, "next");
    update((s) => {
      if (s.lh[hid]) s.lh[hid] = { ...s.lh[hid], status: "done", score: g.score, pass: g.pass, feedback: g.feedback, fix: g.fix, weak: g.weak, added: add.length, seen: false };
      const sc = g.score / 10;
      for (const c of new Set([v.item.concept, ...g.weak].filter(Boolean))) {
        const cur = s.lm[c];
        const val = g.weak.includes(c) ? Math.min(sc, 0.4) : sc;
        s.lm[c] = { n: (cur?.n || 0) + 1, m: Math.round((0.6 * (cur?.m ?? 0.5) + 0.4 * val) * 1000) / 1000, at: Date.now() };
      }
      if (g.pass && v.item.kind === "gen") addXp(s, 8);
    });
  } catch (e) {
    set({ status: "error", err: (e as Error).message });
  } finally {
    jobs.delete(hid);
    const h = getState().lh[hid];
    if (h) listeners.forEach((f) => f(hid, h));
  }
}

/** 출력이 기대와 같은지 (실행 버튼용) */
export const sameOut = (a: string, b: string) => norm(a) === norm(b);
