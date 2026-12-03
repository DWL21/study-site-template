/* N제 계산 생성기: 틀은 genkit.ts, 실제 주제 목록은 R2 콘텐츠(content/gens.ts)에서 온다. */
import { content } from "../content";
import type { GenTopic } from "./genkit";

export * from "./genkit";
export const GEN_TOPICS: GenTopic[] = content().gens;
export const GEN_BY_ID: Record<string, GenTopic> = Object.fromEntries(GEN_TOPICS.map((t) => [t.id, t]));
