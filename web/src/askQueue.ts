import { useSyncExternalStore } from "react";
import { getCodexModel } from "./codexModel";
import { apiBase, authHeader } from "./sync";

/*
 * 꼬리 질문 큐. 앱 전체에서 한 번에 하나씩 차례로 묻는다(앞 답이 기록돼야 다음 질문의 맥락에 들어가므로).
 * 모듈에 두어 다른 슬라이드로 넘어가도 대기 중인 질문이 사라지지 않는다.
 * - 대기 중 취소: 큐에서 뺀다(요청 없음).
 * - 생각하는 중 취소: 요청을 끊는다 → Worker가 프록시 요청을 끊고, 프록시는 codex 를 멈춘다. 기록도 남지 않는다.
 */

export type QA = { id: number; ref: string; title: string; question: string; answer: string; ms: number; created_at: number };
export type Job = {
  id: number;
  ref: string;
  title: string;
  context: string;
  question: string;
  status: "waiting" | "running" | "error";
  error?: string;
  startedAt?: number;
};

let jobs: Job[] = [];
let done: QA[] = []; // 이번 실행에서 받은 답 (펼친 화면이 서버 기록과 합쳐 보여 준다)
let seq = 0;
let ctrl: AbortController | null = null;
let snap = { jobs, done };
const subs = new Set<() => void>();
const emit = () => { snap = { jobs, done }; subs.forEach((f) => f()); };

export function useAskQueue() {
  return useSyncExternalStore((f) => (subs.add(f), () => { subs.delete(f); }), () => snap);
}

export function enqueue(ref: string, title: string, context: string, question: string) {
  jobs = [...jobs, { id: ++seq, ref, title, context, question, status: "waiting" }];
  emit();
  pump();
}

export function cancel(id: number) {
  const job = jobs.find((j) => j.id === id);
  if (!job) return;
  if (job.status === "running") ctrl?.abort(); // run() 이 정리한다
  else { jobs = jobs.filter((j) => j.id !== id); emit(); }
}

export function retry(id: number) {
  jobs = jobs.map((j) => (j.id === id ? { ...j, status: "waiting", error: undefined } : j));
  emit();
  pump();
}

function pump() {
  if (jobs.some((j) => j.status === "running")) return;
  const next = jobs.find((j) => j.status === "waiting");
  if (next) void run(next);
}

const patch = (id: number, p: Partial<Job>) => { jobs = jobs.map((j) => (j.id === id ? { ...j, ...p } : j)); emit(); };

async function run(job: Job) {
  ctrl = new AbortController();
  patch(job.id, { status: "running", startedAt: performance.now() });
  try {
    const r = await fetch(`${apiBase}/ask`, {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ ref: job.ref, title: job.title, context: job.context, question: job.question, codexModel: getCodexModel() }),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(r.status === 429 ? "질문이 몰려 있어요. 잠시 뒤 다시 물어봐 주세요." : "답을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    const { item } = (await r.json()) as { item: QA };
    done = [...done, item];
    jobs = jobs.filter((j) => j.id !== job.id);
    emit();
  } catch (e) {
    if ((e as Error).name === "AbortError") { jobs = jobs.filter((j) => j.id !== job.id); emit(); }
    else patch(job.id, { status: "error", error: (e as Error).message || "답을 받지 못했어요." });
  } finally {
    ctrl = null;
    pump();
  }
}
