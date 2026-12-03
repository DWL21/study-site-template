/*
 * 객관식 N제 엔진.
 * - 주제: 계산 생성기(g-*) + 강의별 개념 객관식(u:<강의 id>).
 * - 숙련도 m(0~1, 지수 이동 평균)이 낮은 주제일수록, 시험 빈도(freq)가 높을수록 자주 낸다.
 * - 틀린 문제는 자동 오답 노트(drillq)에 들어가 몇 문제 뒤 다시 나오고(라이트너 상자),
 *   맞힐 때마다 간격이 벌어지다 3번 연속 맞히면 졸업. 계산 문제는 숫자만 바꾼 유사 문제도 곧바로 낸다.
 */
import { CAT, isPickAll, pickCount, Q_BY_ID, QUESTIONS, type MC } from "../bank";
import { addXp, getState, recordAnswer, update } from "../progress";
import type { DrillTopic } from "../merge";
import { GEN_BY_ID, GEN_TOPICS, rng } from "./gens";

export type Opt = { l: string; text: string; ok: boolean; why: string };
export type Item = {
  key: string;
  topic: string;
  q: string;
  x?: string;
  opts: Opt[];
  p: string;
  /** 고를 개수(모두 고르기면 보기 수) */
  k: number;
  all: boolean;
  qid?: string;
  review?: boolean;
  variant?: boolean;
};

export type Topic = { id: string; name: string; unit: string; freq: number; calc: boolean };

const UNITS = [...new Set(QUESTIONS.filter((q) => q.t === "mc").map((q) => q.c))];
const MC_BY_UNIT: Record<string, MC[]> = Object.fromEntries(UNITS.map((u) => [u, QUESTIONS.filter((q): q is MC => q.t === "mc" && q.c === u)]));

export const TOPICS: Topic[] = [
  ...GEN_TOPICS.map((t) => ({ id: t.id, name: t.name, unit: t.unit, freq: t.freq, calc: true })),
  ...UNITS.map((u) => ({ id: `u:${u}`, name: CAT[u], unit: u, freq: 2, calc: false })),
];
export const TOPIC_BY_ID: Record<string, Topic> = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

const COUNT = "_count";
const PRIOR = 0.5;
export const counter = () => getState().drill[COUNT]?.n || 0;
export const masteryOf = (t?: DrillTopic) => (t ? t.m : PRIOR);
/** 숙련도 70% 미만이면서 2문제 이상 풀어 본 주제 = 약점 */
export const isWeak = (t?: DrillTopic) => !!t && t.n >= 2 && t.m < 0.7;

/* ───────── 문제 만들기 ───────── */

const L = "ABCDE";

export function genItem(topic: string, seed: number): Item {
  const g = GEN_BY_ID[topic];
  const q = g.gen(rng(seed));
  const opts = rng(seed ^ 0x9e3779b9).shuffle(q.opts.slice());
  return { key: `gen:${topic}:${seed}`, topic, q: q.q, x: q.x, p: q.p, k: 1, all: false, opts: opts.map((o, i) => ({ l: L[i], ...o })) };
}

export function mcItem(q: MC): Item {
  const all = isPickAll(q);
  return {
    key: `q:${q.id}`, topic: `u:${q.c}`, qid: q.id, q: q.q, x: q.x, p: q.p, all, k: all ? q.o.length : pickCount(q),
    opts: q.o.map(([l, v, text, why]) => ({ l, text, ok: v === "+", why })),
  };
}

export function itemFromKey(key: string): Item | null {
  if (key.startsWith("gen:")) {
    const [, topic, seed] = key.split(":");
    return GEN_BY_ID[topic] ? genItem(topic, Number(seed)) : null;
  }
  const q = Q_BY_ID[key.slice(2)];
  return q && q.t === "mc" ? mcItem(q) : null;
}

const newSeed = () => (Math.random() * 2 ** 31) >>> 0;

/* ───────── 다음 문제 고르기 ───────── */

export type Mode = "auto" | "weak" | "calc" | "concept" | "review" | "pick";
export type Cfg = { mode: Mode; topics?: string[] };

export function allowedTopics(cfg: Cfg): Topic[] {
  const st = getState().drill;
  switch (cfg.mode) {
    case "calc": return TOPICS.filter((t) => t.calc);
    case "concept": return TOPICS.filter((t) => !t.calc);
    case "pick": return TOPICS.filter((t) => cfg.topics?.includes(t.id));
    case "weak": {
      const weak = TOPICS.filter((t) => isWeak(st[t.id]));
      if (weak.length >= 3) return weak;
      // 약점이 아직 적으면 숙련도 낮은 순 5개
      return [...TOPICS].sort((a, b) => masteryOf(st[a.id]) - masteryOf(st[b.id])).slice(0, 5);
    }
    default: return TOPICS;
  }
}

export const dueReviews = () => {
  const c = counter();
  return Object.entries(getState().drillq).filter(([, v]) => v.due <= c).sort((a, b) => a[1].due - b[1].due);
};

/**
 * 다음 문제. 복습 시점이 된 오답이 있으면 그것부터(모드의 주제 범위 안에서),
 * 없으면 주제 가중치 = 빈도 × (1 + 3 × (1 − 숙련도)) 로 뽑는다.
 * recent: 이번 회차에 낸 문제 key(같은 개념 문제 반복 방지).
 */
export function nextItem(cfg: Cfg, recent: string[]): Item | null {
  const s = getState();
  const allowed = allowedTopics(cfg);
  const ids = new Set(allowed.map((t) => t.id));
  const c = counter();
  const q = Object.entries(s.drillq).filter(([k, v]) => (cfg.mode === "review" || ids.has(v.topic)) && !recent.slice(-2).includes(k));
  const due = q.filter(([, v]) => v.due <= c).sort((a, b) => a[1].due - b[1].due);
  const pickReview = cfg.mode === "review" ? (due[0] || q.sort((a, b) => a[1].due - b[1].due)[0]) : due[0];
  if (pickReview) {
    const it = itemFromKey(pickReview[0]);
    if (it) return { ...it, review: !pickReview[1].variant, variant: pickReview[1].variant };
  }
  if (cfg.mode === "review") return null;
  if (!allowed.length) return null;

  const w = allowed.map((t) => t.freq * (1 + 3 * (1 - masteryOf(s.drill[t.id]))));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  let topic = allowed[allowed.length - 1];
  for (let i = 0; i < allowed.length; i++) { r -= w[i]; if (r <= 0) { topic = allowed[i]; break; } }

  if (topic.calc) return genItem(topic.id, newSeed());
  // 개념 문제: 최근에 안 낸 것 중, 아직 못 맞힌 문제를 우선
  const pool = MC_BY_UNIT[topic.unit].filter((m) => !recent.includes(`q:${m.id}`));
  const list = pool.length ? pool : MC_BY_UNIT[topic.unit];
  const fresh = list.filter((m) => !s.answers[m.id]?.ok);
  const from = fresh.length && Math.random() < 0.7 ? fresh : list;
  return mcItem(from[Math.floor(Math.random() * from.length)]);
}

/* ───────── 채점 기록 ───────── */

const GAPS = [3, 8, 20]; // 상자별 다음 복습까지 문제 수

export const correctPick = (it: Item) => it.opts.filter((o) => o.ok).map((o) => o.l).join("");
export const isCorrect = (it: Item, pick: string) => [...pick].sort().join("") === correctPick(it);

export function record(it: Item, pick: string) {
  const ok = isCorrect(it, pick);
  // 개념 문제는 기존 오답 노트·진도에도 반영 (XP 포함)
  if (it.qid) recordAnswer(it.qid, pick, ok);
  update((s) => {
    const now = Date.now();
    const c = (s.drill[COUNT]?.n || 0) + 1;
    s.drill[COUNT] = { n: c, ok: 0, m: 0, at: now };
    const t = s.drill[it.topic];
    s.drill[it.topic] = {
      n: (t?.n || 0) + 1,
      ok: (t?.ok || 0) + (ok ? 1 : 0),
      m: Math.round((0.65 * (t ? t.m : PRIOR) + 0.35 * (ok ? 1 : 0)) * 1000) / 1000,
      at: now,
    };
    if (!it.qid && ok) addXp(s, 2);

    const cur = s.drillq[it.key];
    if (ok) {
      if (cur) {
        const box = cur.box + 1;
        if (box >= GAPS.length || cur.variant) delete s.drillq[it.key]; // 졸업 (유사 문제는 한 번 맞히면 졸업)
        else s.drillq[it.key] = { ...cur, box, due: c + GAPS[box], at: now };
      }
    } else {
      s.drillq[it.key] = { topic: it.topic, box: 0, due: c + GAPS[0], wrongs: (cur?.wrongs || 0) + 1, at: now };
      // 계산 문제: 숫자만 바꾼 유사 문제를 2문제 뒤에
      if (it.key.startsWith("gen:")) {
        s.drillq[`gen:${it.topic}:${newSeed()}`] = { topic: it.topic, box: 1, due: c + 2, wrongs: 0, at: now, variant: true };
      }
    }
  });
  return ok;
}

/** 이 주제의 오답 노트를 비운다 */
export function clearQueue() {
  update((s) => { for (const k of Object.keys(s.drillq)) delete s.drillq[k]; });
}
