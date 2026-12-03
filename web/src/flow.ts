import { STAGES, stageName } from "./bank";
import { UNITS } from "./data/lessons";
import type { State } from "./progress";

export const stageKey = (unit: string, i: number) => `${unit}-${i}`;

/** 스테이지 i 가 열렸나: 1번은 강의 완료 후, 그 뒤는 앞 스테이지 별 1개 이상 */
export function stageOpen(s: State, unit: string, i: number) {
  if (i === 0) return !!s.lessons[unit]?.done || unit === "tip";
  return (s.stages[stageKey(unit, i - 1)]?.stars || 0) >= 1;
}

export function unitProgress(s: State, unit: string) {
  const stages = STAGES[unit] || [];
  const lesson = s.lessons[unit]?.done ? 1 : 0;
  const cleared = stages.filter((_, i) => (s.stages[stageKey(unit, i)]?.stars || 0) >= 1).length;
  const stars = stages.reduce((a, _, i) => a + (s.stages[stageKey(unit, i)]?.stars || 0), 0);
  const total = 1 + stages.length;
  return { done: lesson + cleared, total, ratio: (lesson + cleared) / total, stars, maxStars: stages.length * 3, lesson: !!lesson, cleared, stages: stages.length };
}

export type Next = { to: string; label: string; sub: string };

/** 지금 할 차례인 학습 단계 */
export function nextStep(s: State): Next {
  for (const u of UNITS) {
    const stages = STAGES[u.id] || [];
    if (!s.lessons[u.id]?.done) {
      const at = s.lessons[u.id]?.slide || 0;
      return { to: `/u/${u.id}/lesson`, label: u.no === 0 ? `오리엔테이션 · ${u.title}` : `${u.no}강 ${u.title}`, sub: at ? `강의 ${at + 1}/${u.slides.length}장부터 이어서` : "강의 듣기" };
    }
    for (let i = 0; i < stages.length; i++) {
      if ((s.stages[stageKey(u.id, i)]?.stars || 0) < 1) {
        return { to: `/u/${u.id}/s/${i}`, label: `${u.no}강 ${u.title}`, sub: `${stageName(u.id, i)} (${i + 1}/${stages.length})` };
      }
    }
  }
  if (Object.keys(s.wrong).length) return { to: "/review", label: "오답 노트", sub: `${Object.keys(s.wrong).length}문제가 기다리고 있어요` };
  return { to: "/exam", label: "실전 모의고사", sub: "모든 강의를 마쳤어요. 실력을 확인해 봅시다" };
}
