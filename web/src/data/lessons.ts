import type { UnitData } from "./types";
import { SITE } from "../site";

export type { Check, Slide, Unit } from "./types";

/*
 * 강의 원고는 units/ 폴더의 파일마다 하나(NN-id.ts, default export UnitData).
 * 파일 이름 순서(00, 01, …)가 곧 강의 순서다. 새 강의는 파일만 추가하면 된다.
 */
const mods = import.meta.glob<{ default: UnitData }>("./units/[0-9]*.ts", { eager: true });
export const DATA: UnitData[] = Object.keys(mods).sort().map((k) => mods[k].default);

/** 홈 화면의 부(part) 제목. 순서도 이 객체의 순서 */
export const PARTS = SITE.parts;

export const UNITS = DATA.map((d) => d.unit);
export const UNIT_BY_ID = Object.fromEntries(UNITS.map((u) => [u.id, u]));
