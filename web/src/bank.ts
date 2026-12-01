import { DATA } from "./data/lessons";
import type { MCQ, RawQuestion, WQ } from "./data/types";
import { SITE } from "./site";

export type { Option } from "./data/types";
/** 문제 + 소속 강의(c) + 강의 안 번호(n) */
export type Question = RawQuestion & { c: string; n: number };
export type MC = MCQ & { c: string; n: number };
export type W = WQ & { c: string; n: number };

export const QUESTIONS: Question[] = DATA.flatMap((d) => d.questions.map((q, i) => ({ ...q, c: d.unit.id, n: i + 1 }) as Question));
export const CAT: Record<string, string> = Object.fromEntries(DATA.map((d) => [d.unit.id, d.unit.title]));
export const NOTES: Record<string, string> = Object.fromEntries(DATA.filter((d) => d.notes).map((d) => [d.unit.id, d.notes]));
export const Q_BY_ID: Record<string, Question> = Object.fromEntries(QUESTIONS.map((q) => [q.id, q]));
const NO: Record<string, number> = Object.fromEntries(DATA.map((d) => [d.unit.id, d.unit.no]));

/** 객관식 정답 문자들 (정렬) */
export const answerOf = (q: MC) => q.o.filter((o) => o[1] === "+").map((o) => o[0]).join("");
/** 고를 개수 */
export const pickCount = (q: MC) => q.o.filter((o) => o[1] === "+").length;
export const isRight = (q: MC, pick: string) => [...pick].sort().join("") === answerOf(q);

/** 답을 다 했나: 객관식은 개수만큼 골랐을 때, 서술형은 뭔가 썼을 때 */
export const isAnswered = (q: Question, pick: string) => (q.t === "mc" ? pick.length === pickCount(q) : pick.trim().length > 0);

/** 서술형 10점 만점에 이 점수 이상이면 정답으로 친다 */
export const PASS_SCORE = SITE.passScore;

export const STAGE_SIZE = 5;

/** 강의별 문항을 5문제씩 스테이지로 나눈다. 마지막 묶음이 3문제 미만이면 앞 스테이지에 붙인다. */
export const STAGES: Record<string, string[][]> = {};
for (const d of DATA) {
  const ids = d.questions.map((q) => q.id);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += STAGE_SIZE) chunks.push(ids.slice(i, i + STAGE_SIZE));
  if (chunks.length > 1 && chunks[chunks.length - 1].length < 3) {
    const last = chunks.pop()!;
    chunks[chunks.length - 1].push(...last);
  }
  STAGES[d.unit.id] = chunks;
}

export const qLabel = (q: Question) => `${NO[q.c]}강-${q.n}`;
export const qKind = (q: Question) => (q.t === "mc" ? "객관식" : q.short ? "단답·코드" : "서술형");
/** 목록에 보일 한 줄 제목 */
export const qTitle = (q: Question) => q.q.replace(/\*\*/g, "").replace(/`/g, "").replace(/\s+/g, " ").slice(0, 90);
