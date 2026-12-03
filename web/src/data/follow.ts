/* 따라하기: 형식·도우미는 followTypes.ts, 실제 목록은 R2 콘텐츠(content/follow.ts)에서 온다. */
import { content } from "../content";
import type { Follow } from "./followTypes";

export * from "./followTypes";
export const FOLLOWS: Follow[] = content().follows;
export const FOLLOW_BY_ID: Record<string, Follow> = Object.fromEntries(FOLLOWS.map((f) => [f.id, f]));
