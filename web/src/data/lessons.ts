import type { UnitData } from "./types";
import { SITE } from "../site";
import { EXTRA_MC } from "./extraMc";

export type { Check, Slide, Unit } from "./types";

/*
 * 강의 원고는 units/ 폴더의 파일마다 하나(NN-id.ts, default export UnitData).
 * 파일 이름 순서(00, 01, …)가 곧 강의 순서다. 새 강의는 파일만 추가하면 된다.
 */
const mods = import.meta.glob<{ default: UnitData }>("./units/[0-9]*.ts", { eager: true });
export const DATA: UnitData[] = Object.keys(mods).sort().map((k) => {
  const d = mods[k].default;
  // 기말 형식(객관식 위주)에 맞춘 보강 객관식을 그 강의에 붙인다. 객관식이 앞, 주관식이 뒤.
  const qs = [...d.questions, ...(EXTRA_MC[d.unit.id] || [])];
  return { ...d, questions: [...qs.filter((q) => q.t === "mc"), ...qs.filter((q) => q.t === "w")] };
});

/** 홈 화면의 부(part) 제목. 순서도 이 객체의 순서 */
export const PARTS = SITE.parts;

export const UNITS = DATA.map((d) => d.unit);
export const UNIT_BY_ID = Object.fromEntries(UNITS.map((u) => [u.id, u]));
