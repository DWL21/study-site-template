/* 실습 문제: 실제 목록은 content/labs.ts(git 제외, R2 배포)에서 온다. 형식은 labTypes.ts */
import { content } from "../content";
import type { Lab } from "./labTypes";

export const LABS: Lab[] = content().labs;
export const LAB_BY_ID: Record<string, Lab> = Object.fromEntries(LABS.map((l) => [l.id, l]));
