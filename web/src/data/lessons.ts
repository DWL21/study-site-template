import type { UnitData } from "./types";
import { SITE } from "../site";
import { content } from "../content";

export type { Check, Slide, Unit } from "./types";

/*
 * 강의 원고는 content/units/NN-id.ts (git 제외, R2 배포). 파일 이름 순서가 강의 순서이고,
 * scripts/content.mjs 가 그 순서대로 묶어 content().units 로 들어온다.
 */
const { units, extraMc: EXTRA_MC } = content();
export const DATA: UnitData[] = units.map((d) => {
  // 기말 형식(객관식 위주)에 맞춘 보강 객관식을 그 강의에 붙인다. 객관식이 앞, 주관식이 뒤.
  const qs = [...d.questions, ...(EXTRA_MC[d.unit.id] || [])];
  return { ...d, questions: [...qs.filter((q) => q.t === "mc"), ...qs.filter((q) => q.t === "w")] };
});

/** 홈 화면의 부(part) 제목. 순서도 이 객체의 순서 */
export const PARTS = SITE.parts;

export const UNITS = DATA.map((d) => d.unit);
export const UNIT_BY_ID = Object.fromEntries(UNITS.map((u) => [u.id, u]));
