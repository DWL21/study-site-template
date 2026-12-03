/*
 * 오답 복습 간격. 실제 날짜가 아니라 "그 뒤로 푼 문제 수"로 잰다.
 *
 * - 틀리면(모르겠음 포함) 단계 0 으로: 바로 다음이 아니라 몇 문제 뒤에 다시 나온다.
 * - 맞힐 때마다 단계가 하나 오르고, 간격의 중앙값이 BASE × RATIO^단계 로 로그 스케일로 벌어진다(약 4 → 12 → 36 → 108 문제).
 * - 실제 간격은 로그 공간에서 정규분포(로그정규): ln(간격) ~ N(ln(중앙값), SIGMA²). 매번 조금씩 달라서 한꺼번에 몰리지 않는다.
 * - 마지막 단계에서 맞히면 졸업(목록에서 빠짐). 복습 중에 틀리면 단계 0 부터 다시.
 */
export type Card = { stage: number; due: number; reps: number; lapses: number };

const BASE = 4;
const RATIO = 3;
const SIGMA = 0.35;
/** 이 단계에서 맞히면 졸업 */
export const LAST_STAGE = 3;

/** 표준 정규분포 (Box–Muller) */
function gauss() {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

/** 단계별 간격 중앙값(문제 수) */
export const median = (stage: number) => BASE * RATIO ** stage;

/** 로그정규 표본 간격 (최소 2문제 — 바로 다음엔 안 나오게) */
export function gap(stage: number) {
  return Math.max(2, Math.round(Math.exp(Math.log(median(stage)) + SIGMA * gauss())));
}

/** 틀렸을 때: 단계 0, 몇 문제 뒤 */
export function onWrong(c: Card | null, n: number): Card {
  return { stage: 0, due: n + gap(0), reps: (c?.reps || 0) + 1, lapses: (c?.lapses || 0) + (c ? 1 : 0) };
}

/** 맞혔을 때: 다음 단계로(null = 졸업) */
export function onRight(c: Card, n: number): Card | null {
  if (c.stage >= LAST_STAGE) return null;
  const stage = c.stage + 1;
  return { ...c, stage, due: n + gap(stage), reps: c.reps + 1 };
}

/** 예전 형식(시간 기준 카드 등)의 기록을 지금 형식으로 — 바로 복습 대상으로 */
export function asCard(x: Partial<Card> & Record<string, unknown>, n: number): Card {
  if (typeof x.stage === "number" && typeof x.due === "number" && x.due < 1e9) return x as Card;
  return { stage: 0, due: n, reps: Number(x.reps) || 0, lapses: Number(x.lapses) || 0 };
}
