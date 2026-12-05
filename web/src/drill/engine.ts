/*
 * 객관식 N제 엔진.
 * - 주제: 계산 생성기(g-*) + 강의별 개념 객관식(u:<강의 id>).
 * - 숙련도 m(0~1, 지수 이동 평균)이 낮은 주제일수록, 시험 빈도(freq)가 높을수록 자주 낸다.
 * - 틀린 문제는 자동 오답 노트(drillq)에 들어가, 그 뒤로 푼 문제 수 기준 로그정규 간격(drill/srs.ts)으로
 *   몇 문제 뒤 → 십여 문제 뒤 → 수십 문제 뒤 … 다시 나오고, 4번 연달아 맞히면 졸업. 계산 문제는 숫자만 바꾼 유사 문제도.
 */
import { CAT, isPickAll, pickCount, Q_BY_ID, QUESTIONS, type MC } from "../bank";
import { addXp, getState, recordAnswer, update } from "../progress";
import type { DrillTopic } from "../merge";
import { GEN_BY_ID, GEN_TOPICS, rng } from "./gens";
import { asCard, gap, onRight, onWrong } from "./srs";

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

/** 보기 순서를 섞는다 (정답 판정은 보기의 원래 문자 l 로 하므로 그대로) */
const shuffled = (it: Item): Item => {
  const o = it.opts.slice();
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  // 섞은 뒤에도 원래 순서라면 적어도 두 보기의 위치를 바꾼다.
  if (o.length > 1 && o.every((option, i) => option === it.opts[i])) {
    [o[0], o[1]] = [o[1], o[0]];
  }
  return { ...it, opts: o };
};

/**
 * 복습으로 다시 낼 문제. 외운 위치로 맞히지 않게 보기 순서를 섞고,
 * 계산 문제는 같은 주제로 숫자를 새로 뽑는다(카드 key 는 그대로 둬서 복습 기록이 이어진다).
 */
export function reviewItem(key: string): Item | null {
  if (key.startsWith("gen:")) {
    const topic = key.split(":")[1];
    return GEN_BY_ID[topic] ? { ...genItem(topic, newSeed()), key } : null;
  }
  const it = itemFromKey(key);
  return it ? shuffled(it) : null;
}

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

/** 지금 복습할 카드들 (오래 기다린 순) */
export const dueReviews = (s = getState()) => {
  const n = s.drill[COUNT]?.n || 0;
  return Object.entries(s.drillq).map(([k, v]) => [k, { ...v, ...asCard(v, n) }] as const).filter(([, v]) => v.due <= n).sort((a, b) => a[1].due - b[1].due);
};
/** 예전 형식(시간 기준) 카드를 한 번만 지금 형식으로 바꿔 저장한다. 한꺼번에 몰리지 않게 다음 20문제에 흩어 놓는다. */
export function migrateQueue() {
  const s0 = getState();
  const old = Object.entries(s0.drillq).filter(([, v]) => typeof v.stage !== "number" || v.due > 1e9);
  if (!old.length) return;
  update((s) => {
    const n = s.drill[COUNT]?.n || 0;
    old.forEach(([k], i) => {
      const v = s.drillq[k];
      if (v) s.drillq[k] = { topic: v.topic, at: v.at, ...(v.variant ? { variant: true } : {}), stage: 0, due: n + 1 + Math.round((i * 20) / old.length), reps: v.reps || 0, lapses: v.lapses || 0 };
    });
  });
}

/** 복습 카드 수, 지금 낼 수, 다음 복습까지 남은 문제 수 */
export function reviewStats(s = getState()) {
  const n = s.drill[COUNT]?.n || 0;
  const cards = Object.values(s.drillq).map((v) => asCard(v, n));
  const later = cards.filter((c) => c.due > n).map((c) => c.due - n);
  return { total: cards.length, due: cards.filter((c) => c.due <= n).length, next: later.length ? Math.min(...later) : null };
}

/** key → 주제 id */
export const topicOfKey = (key: string) => (key.startsWith("gen:") ? key.split(":")[1] : `u:${Q_BY_ID[key.slice(2)]?.c ?? ""}`);

/**
 * 다음 문제. 같은 유형이 연달아 나오지 않게 섞는다(interleaving).
 * - 직전 2문제와 같은 주제는 피한다(복습 카드도 마찬가지 — 다른 주제 복습이나 새 문제를 먼저).
 * - 복습 시점이 된 카드가 있으면 그것부터(오래 기다린 순). 단 복습이 2문제 연달아 나왔으면 새 문제 하나를 끼운다.
 * - 새 문제는 주제 가중치 = 빈도 × (1 + 1.5 × (1 − 숙련도)) × 0.3^(최근 6문제 중 그 주제 수).
 * recent: 이번 회차에 낸 문제 key.
 */
export function nextItem(cfg: Cfg, recent: string[], reviewStreak = 0): Item | null {
  const s = getState();
  const allowed = allowedTopics(cfg);
  const ids = new Set(allowed.map((t) => t.id));
  const recentTopics = recent.map(topicOfKey);
  const last2 = new Set(recentTopics.slice(-2));
  const window = recentTopics.slice(-6);

  // 복습 모드는 아직 때가 안 된 카드도 가까운 순으로 낸다(푼 문제 수로 재므로 복습만 하면 시점이 오지 않으니까)
  const n = s.drill[COUNT]?.n || 0;
  const pool = cfg.mode === "review"
    ? Object.entries(s.drillq).map(([k, v]) => [k, { ...v, ...asCard(v, n) }] as const).sort((a, b) => a[1].due - b[1].due)
    : dueReviews(s);
  const due = pool.filter(([k, v]) => (cfg.mode === "review" || ids.has(v.topic)) && !recent.slice(-3).includes(k));
  // 직전과 다른 주제의 복습 우선, 복습 모드에서 그런 게 없으면 같은 주제라도
  // 복습만 연달아 나오지 않게: 복습 모드가 아니면 복습 2문제 뒤엔 새 문제 하나
  const pickReview = cfg.mode !== "review" && reviewStreak >= 2 ? undefined : due.find(([, v]) => !last2.has(v.topic)) ?? (cfg.mode === "review" ? due[0] : undefined);
  if (pickReview) {
    const it = reviewItem(pickReview[0]);
    if (it) return { ...it, review: !pickReview[1].variant, variant: pickReview[1].variant };
  }
  if (cfg.mode === "review") return null;
  if (!allowed.length) return null;

  // 직전 2문제 주제는 다른 선택지가 있으면 빼고, 최근에 많이 나온 주제일수록 덜 뽑는다
  const cand = allowed.length > 2 ? allowed.filter((t) => !last2.has(t.id)) : allowed;
  const w = cand.map((t) => t.freq * (1 + 1.5 * (1 - masteryOf(s.drill[t.id]))) * 0.3 ** window.filter((x) => x === t.id).length);
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  let topic = cand[cand.length - 1];
  for (let i = 0; i < cand.length; i++) { r -= w[i]; if (r <= 0) { topic = cand[i]; break; } }

  if (topic.calc) return genItem(topic.id, newSeed());
  // 개념 문제: 최근에 안 낸 것 중, 아직 못 맞힌 문제를 우선
  const mcs = MC_BY_UNIT[topic.unit].filter((m) => !recent.includes(`q:${m.id}`));
  const list = mcs.length ? mcs : MC_BY_UNIT[topic.unit];
  const fresh = list.filter((m) => !s.answers[m.id]?.ok);
  const from = fresh.length && Math.random() < 0.7 ? fresh : list;
  return mcItem(from[Math.floor(Math.random() * from.length)]);
}

/* ───────── 채점 기록 ───────── */

export const correctPick = (it: Item) => it.opts.filter((o) => o.ok).map((o) => o.l).sort().join("");
export const isCorrect = (it: Item, pick: string) => [...pick].sort().join("") === correctPick(it);

/**
 * 답을 냈을 때: 주제 숙련도·통계·XP 를 기록하고 오답 노트 카드를 갱신한다.
 * 틀림(모르겠음 포함) → 단계 0, 몇 문제 뒤. 복습 카드를 맞힘 → 다음 단계(간격이 로그 스케일로 벌어짐), 마지막 단계면 졸업.
 */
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

    const raw = s.drillq[it.key];
    const cur = raw ? asCard(raw, c) : null;
    if (ok) {
      if (!raw) return;
      const next = raw.variant ? null : onRight(cur!, c);
      if (next) s.drillq[it.key] = { topic: it.topic, at: now, ...next };
      else delete s.drillq[it.key];
      return;
    }
    s.drillq[it.key] = { topic: it.topic, at: now, ...onWrong(cur, c) };
    // 계산 문제: 숫자만 바꾼 유사 문제도 (한 번 맞히면 빠짐)
    if (it.key.startsWith("gen:") && !raw?.variant) {
      s.drillq[`gen:${it.topic}:${newSeed()}`] = { topic: it.topic, at: now, variant: true, stage: 0, due: c + gap(0) + 1, reps: 0, lapses: 0 };
    }
  });
  return ok;
}

/** 오답 노트를 비운다 */
export function clearQueue() {
  update((s) => { for (const k of Object.keys(s.drillq)) delete s.drillq[k]; });
}
