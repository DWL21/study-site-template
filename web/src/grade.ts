import { getCodexModel } from "./codexModel";
import { apiBase, authHeader } from "./sync";
import type { W } from "./bank";
import { LS } from "./site";

/** GPT(pahidc Codex) 채점 결과 */
export type Grade = { score: number; feedback: string; missing: string[] };

/*
 * 같은 답안을 다시 채점하지 않도록 이 기기에 결과를 남긴다(오답 노트·모의고사 해설에서 다시 볼 때).
 * 프록시는 동시 2개까지 돌리므로 여기서도 2개씩만 보낸다.
 */
const CACHE = `${LS}grades`;
type Cache = Record<string, Grade>;
const keyOf = (q: W, answer: string, model = getCodexModel()) => {
  let h = 0;
  const s = `${q.id}\u0000${answer.trim()}`;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  const key = `${q.id}:${h}`;
  // 기존 캐시는 6.2 Sol로 채점된 결과다.
  return model === "gpt-6.2-sol" ? key : `${model}:${key}`;
};
function readCache(): Cache {
  try { return JSON.parse(localStorage.getItem(CACHE) || "{}"); } catch { return {}; }
}
function writeCache(k: string, g: Grade) {
  try {
    const c = readCache();
    c[k] = g;
    const keys = Object.keys(c);
    if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((x) => delete c[x]);
    localStorage.setItem(CACHE, JSON.stringify(c));
  } catch { /* noop */ }
}
export const cachedGrade = (q: W, answer: string): Grade | null => readCache()[keyOf(q, answer)] || null;

let running = 0;
const waiting: (() => void)[] = [];
const slot = () => new Promise<void>((res) => { if (running < 2) { running++; res(); } else waiting.push(() => { running++; res(); }); });
const release = () => { running--; waiting.shift()?.(); };

export async function gradeAnswer(q: W, answer: string, opts: { force?: boolean; signal?: AbortSignal } = {}): Promise<Grade> {
  const { force, signal } = opts;
  const codexModel = getCodexModel();
  const key = keyOf(q, answer, codexModel);
  const hit = !force && readCache()[key];
  if (hit) return hit;
  if (!answer.trim()) return { score: 0, feedback: "답안이 비어 있어요.", missing: q.r };
  await slot();
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${apiBase}/grade`, {
        method: "POST",
        signal,
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ qid: q.id, question: q.q, code: q.x, model: q.a, rubric: q.r, answer, codexModel }),
      });
      // 프록시가 바쁘면 잠깐 쉬었다 다시
      if (res.status === 429 && attempt < 4) { await new Promise((r) => setTimeout(r, 3000 * (attempt + 1))); continue; }
      if (!res.ok) throw new Error(res.status === 429 ? "채점기가 바빠요. 잠시 후 다시 눌러 주세요." : `채점에 실패했어요 (${res.status})`);
      const { grade } = (await res.json()) as { grade: Grade };
      writeCache(key, grade);
      return grade;
    }
  } finally {
    release();
  }
}
