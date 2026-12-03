/*
 * 강의·문제(콘텐츠) 저장소. 콘텐츠는 git 에 없고 Cloudflare R2 에 있다(content/ → scripts/content.mjs 로 묶어 올림).
 * 앱이 뜨기 전에 main.tsx 가 Worker /api/content(입장 비밀번호 필요)에서 받아 setContent() 하고, 그다음 App 을 불러온다.
 * 그래서 bank.ts·lessons.ts 처럼 모듈을 불러올 때 계산하는 코드도 콘텐츠가 채워진 뒤에 돈다.
 */
import type { RawQuestion, UnitData } from "./data/types";
import type { Lab } from "./data/labTypes";
import type { Follow } from "./data/followTypes";
import type { GenTopic } from "./drill/genkit";
import { apiBase, authHeader } from "./sync";

export type Content = {
  units: UnitData[];
  extraMc: Record<string, RawQuestion[]>;
  labs: Lab[];
  follows: Follow[];
  gens: GenTopic[];
  /** 모의고사 화면의 시험 안내(교수님 공지 요약 등) */
  examNote?: string;
};

let C: Content = { units: [], extraMc: {}, labs: [], follows: [], gens: [] };
export const content = () => C;
export function setContent(c: Partial<Content>) {
  C = { ...C, ...c };
}

const CACHE = "study-content";

/** R2 의 콘텐츠 모듈(ESM, default export)을 받아 실행한다. 오프라인이면 마지막으로 받은 것을 쓴다. */
export async function loadContent(): Promise<void> {
  const url = `${apiBase}/content`;
  let text: string | null = null;
  try {
    const res = await fetch(url, { headers: authHeader(), cache: "no-cache" });
    if (res.status === 401) throw Object.assign(new Error("비밀번호가 필요해요"), { status: 401 });
    if (!res.ok) throw new Error(`콘텐츠를 받지 못했어요 (${res.status})`);
    text = await res.text();
    try { await (await caches.open(CACHE)).put(url, new Response(text, { headers: { "Content-Type": "text/javascript" } })); } catch { /* noop */ }
  } catch (e) {
    if ((e as { status?: number }).status === 401) throw e;
    try { const hit = await (await caches.open(CACHE)).match(url); text = hit ? await hit.text() : null; } catch { /* noop */ }
    if (text === null) throw e;
  }
  const blob = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
  try {
    const mod = (await import(/* @vite-ignore */ blob)) as { default: Content };
    setContent(mod.default);
  } finally {
    URL.revokeObjectURL(blob);
  }
}
