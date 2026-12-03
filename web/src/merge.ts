/*
 * 여러 기기의 진도를 하나로 합친다. Worker(서버)와 브라우저가 같은 코드를 쓴다.
 *
 * 충돌은 "최신 변경이 이긴다". 단위는 기록 하나(강의 하나, 스테이지 하나, 문제 하나, 하루 XP, 설정 …).
 * 기록마다 마지막으로 바뀐 시각(stamps)을 두고, 두 기기 중 더 늦게 바뀐 쪽 값을 쓴다.
 * 지워진 기록(오답 노트 졸업 등)은 값 없이 시각만 남겨 지운 것도 최신이면 이긴다.
 * "처음부터 다시"는 resetAt 이전의 모든 기록을 버린다.
 */
export type AnswerRec = { last: string; ok: boolean; tries: number; streak: number; at: number };
export type StageRec = { best: number; total: number; stars: number };
export type LessonRec = { slide: number; done: boolean; checks: Record<number, boolean> };
export type ExamRec = { at: number; total: number; score: number; mins: number };
/** 실습 기록: 통과 여부, 최고 통과 수, 시도 수, 마지막 코드(기기 간 이어 쓰기) */
export type LabRec = { passed: boolean; best: number; total: number; tries: number; at: number; code?: string };
/** N제 주제별 숙련도: 푼 수, 맞힌 수, 지수 이동 평균 숙련도(0~1). "_count" 기록의 n 은 지금까지 푼 문제 수(복습 시점 계산용) */
export type DrillTopic = { n: number; ok: number; m: number; at: number };
/** N제 자동 오답 노트: Anki 식 카드(drill/srs.ts). due 는 다시 낼 시각(ms), ivl 은 복습 간격(일) */
export type DrillItem = {
  topic: string; at: number; variant?: boolean;
  ease: number; ivl: number; learn: number; due: number; reps: number; lapses: number;
};
/** 실습 따라하기 기록: 통과한 가장 높은 단계(0~3), 반복 횟수, 최고 정확도(%), 최고 타수(분당 글자) */
export type FollowRec = { lv: number; reps: number; acc: number; cpm: number; at: number };
/** 실습 드릴 재생목록 항목: 순서(ord 작은 게 먼저), 종류(기존 실습·따라하기·AI 문제), 왜 들어왔는지 */
export type LQItem = { ord: number; kind: "lab" | "follow" | "gen"; ref?: string; task?: import("./drill/concepts").GenTask; concept: string; why?: string; at: number };
/** 실습 드릴 제출 기록: 채점은 백그라운드라 status 가 grading → done/error */
export type LHItem = {
  title: string; kind: "lab" | "follow" | "gen"; ref?: string; task?: import("./drill/concepts").GenTask; concept: string; code: string; at: number;
  status: "grading" | "done" | "error"; tests?: string; run?: string; score?: number; pass?: boolean; feedback?: string; fix?: string; weak?: string[]; added?: number; err?: string; seen?: boolean;
};
/** 실습 드릴 개념별 숙련도 */
export type LMItem = { n: number; m: number; at: number };
export type State = {
  v: 1;
  lessons: Record<string, LessonRec>;
  stages: Record<string, StageRec>; // key: `${unit}-${index}`
  answers: Record<string, AnswerRec>;
  wrong: Record<string, number>; // 오답 노트: qid → 연속 정답 수(2가 되면 졸업)
  xp: number; // = days 합계
  days: Record<string, number>; // YYYY-MM-DD → 그날 얻은 XP
  ko: boolean; // 한글 해석 기본 펼침
  exams: ExamRec[];
  labs: Record<string, LabRec>;
  drill: Record<string, DrillTopic>;
  drillq: Record<string, DrillItem>;
  follow: Record<string, FollowRec>;
  lq: Record<string, LQItem>;
  lh: Record<string, LHItem>;
  lm: Record<string, LMItem>;
  updatedAt: number;
  stamps: Record<string, number>; // 기록 경로 → 마지막 변경 시각
  resetAt: number;
};

export const blank = (): State => ({
  v: 1, lessons: {}, stages: {}, answers: {}, wrong: {}, xp: 0, days: {}, ko: false, exams: [], labs: {}, drill: {}, drillq: {}, follow: {}, lq: {}, lh: {}, lm: {}, updatedAt: 0, stamps: {}, resetAt: 0,
});

export function normalize(s: unknown): State {
  const b = blank();
  if (!s || typeof s !== "object" || (s as State).v !== 1) return b;
  const n = { ...b, ...(s as State) };
  n.stamps = { ...(n.stamps || {}) };
  return n;
}

const MAPS = ["lessons", "stages", "answers", "wrong", "days", "labs", "drill", "drillq", "follow", "lq", "lh", "lm"] as const;

/** 기록 경로 → 값(JSON 문자열). 비교와 합치기의 단위. */
export function records(s: State): Map<string, string> {
  const m = new Map<string, string>();
  for (const k of MAPS) for (const [id, v] of Object.entries(s[k])) m.set(`${k}.${id}`, JSON.stringify(v));
  for (const e of s.exams) m.set(`exams.${e.at}`, JSON.stringify(e));
  m.set("ko", JSON.stringify(s.ko));
  return m;
}

function build(recs: Map<string, string>, stamps: Record<string, number>, resetAt: number): State {
  const out = blank();
  out.stamps = stamps;
  out.resetAt = resetAt;
  for (const [path, json] of recs) {
    const dot = path.indexOf(".");
    const head = dot < 0 ? path : path.slice(0, dot);
    const id = path.slice(dot + 1);
    const v = JSON.parse(json);
    if (head === "ko") out.ko = v;
    else if (head === "exams") out.exams.push(v);
    else (out[head as (typeof MAPS)[number]] as Record<string, unknown>)[id] = v;
  }
  out.exams.sort((p, q) => p.at - q.at);
  out.xp = Object.values(out.days).reduce((a, n) => a + n, 0);
  out.updatedAt = Math.max(0, ...Object.values(stamps));
  return out;
}

/** 기록이 바뀐 경로에 now 를 찍는다 (브라우저에서 진도를 바꿀 때마다) */
export function stampChanges(prev: State, next: State, now: number) {
  const a = records(prev), b = records(next);
  for (const p of new Set([...a.keys(), ...b.keys()])) {
    if (a.get(p) !== b.get(p)) next.stamps[p] = now;
  }
}

export function merge(aIn: unknown, bIn: unknown): State {
  const a = normalize(aIn), b = normalize(bIn);
  const ra = records(a), rb = records(b);
  const resetAt = Math.max(a.resetAt, b.resetAt);
  // 예전 형식(시각 없음)의 기록은 그 상태의 updatedAt 에 바뀐 것으로 본다
  const stampOf = (s: State, r: Map<string, string>, p: string) => s.stamps[p] ?? (r.has(p) ? s.updatedAt : 0);

  const recs = new Map<string, string>();
  const stamps: Record<string, number> = {};
  for (const p of new Set([...ra.keys(), ...rb.keys(), ...Object.keys(a.stamps), ...Object.keys(b.stamps)])) {
    const ta = stampOf(a, ra, p), tb = stampOf(b, rb, p);
    const [t, r] = ta >= tb ? [ta, ra] : [tb, rb];
    if (t < resetAt) continue; // 초기화 이전 기록은 버림
    stamps[p] = t;
    const v = r.get(p);
    if (v !== undefined) recs.set(p, v);
  }
  return build(recs, stamps, resetAt);
}
