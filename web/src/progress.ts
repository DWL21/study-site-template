import { useSyncExternalStore } from "react";

/* 진도는 브라우저(localStorage)에 바로 저장하고, sync.ts 가 Worker(→ D1)와 자동으로 맞춘다. */

import { blank, normalize, stampChanges, type State } from "./merge";
import { LS } from "./site";
export type { AnswerRec, LabRec, StageRec, State } from "./merge";

const KEY = `${LS}v1`;

function load(): State {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch { /* noop */ }
  return blank();
}

let state = load();
const subs = new Set<() => void>();
/** 사용자가 진도를 바꿨을 때만 알림 (동기화 결과 반영은 제외) → 서버로 올릴 신호 */
const localSubs = new Set<() => void>();
export const onLocalChange = (f: () => void) => (localSubs.add(f), () => { localSubs.delete(f); });

function commit(next: State, fromSync = false) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* noop */ }
  subs.forEach((f) => f());
  if (!fromSync) localSubs.forEach((f) => f());
}

/** 서버와 합친 결과를 반영한다 (다시 올리지 않음) */
export function replaceFromSync(next: State) {
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  commit(next, true);
}

export const getState = () => state;
export function useProgress(): State {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function update(fn: (s: State) => void) {
  const next = structuredClone(state);
  fn(next);
  const now = Date.now();
  stampChanges(state, next, now);
  next.updatedAt = now;
  commit(next);
}

export function addXp(s: State, n: number) {
  s.xp += n;
  const t = today();
  s.days[t] = (s.days[t] || 0) + n;
}

/** 오늘부터 거꾸로 이어진 학습일 수 (오늘 아직 안 했으면 어제부터 셈) */
export function streak(s: State) {
  let n = 0;
  const d = new Date();
  const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (!s.days[key(d)]) d.setDate(d.getDate() - 1);
  while (s.days[key(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/** 문제 하나를 채점해 기록한다. 처음 맞히면 +10XP, 다시 맞히면 +3XP. 오답 노트도 갱신. */
export function recordAnswer(qid: string, pick: string, ok: boolean, opts: { xp?: boolean } = {}) {
  update((s) => {
    const prev = s.answers[qid];
    s.answers[qid] = {
      last: pick,
      ok,
      tries: (prev?.tries || 0) + 1,
      streak: ok ? (prev?.streak || 0) + 1 : 0,
      at: Date.now(),
    };
    if (opts.xp !== false && ok) addXp(s, prev?.ok ? 3 : 10);
    if (!ok) s.wrong[qid] = 0;
    else if (qid in s.wrong) {
      s.wrong[qid] += 1;
      if (s.wrong[qid] >= 2) delete s.wrong[qid];
    }
  });
}

export const starsFor = (score: number, total: number) => {
  const r = total ? score / total : 0;
  return r >= 1 ? 3 : r >= 0.8 ? 2 : r >= 0.6 ? 1 : 0;
};

/** 모든 진도를 지운다. resetAt 이전 기록은 다른 기기와 합칠 때도 버려지므로 모든 기기에서 지워진다. */
export function resetAll() {
  const now = Date.now();
  commit({ ...blank(), ko: state.ko, updatedAt: now, resetAt: now, stamps: { ko: now } });
}

export function setTheme(t: "light" | "dark" | null) {
  try {
    if (t) localStorage.setItem(`${LS}theme`, t);
    else localStorage.removeItem(`${LS}theme`);
  } catch { /* noop */ }
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
