import type { RawQuestion } from "../web/src/data/types";

/**
 * 강의 파일과 따로 관리하는 보강 객관식(강의 id → 문제들). 시험 형식(예: 객관식 위주, "모두 고르시오")에 맞춰
 * 강의 노트·녹취에서 뽑은 문제를 여기에 더하면 그 강의의 스테이지·모의고사·N제에 섞인다.
 */
export const EXTRA_MC: Record<string, RawQuestion[]> = {};
