/* 실습 드릴의 개념 태그(과목별로 채운다). Worker(Codex 프롬프트)와 브라우저가 함께 쓴다. */
export const CONCEPTS: Record<string, string> = {
  basic: "변수·조건·반복",
  io: "입출력·인자",
  "sh-basic": "셸 변수·인자·따옴표",
};
export const CONCEPT_IDS = Object.keys(CONCEPTS);

/** 실습 문제 id → 개념 */
export const LAB_CONCEPT: Record<string, string> = {
  "sample-sum": "basic", "sample-args": "sh-basic",
};

/** 따라하기 id → 개념 */
export const FOLLOW_CONCEPT: Record<string, string> = {
  "f-sample-loop": "basic", "f-sample-sh": "sh-basic",
};

/** AI 가 만든 연습 문제 */
export type GenTask = {
  title: string;
  concept: string;
  statement: string;
  lang: "c" | "sh";
  starter: string;
  stdin: string;
  args: string[];
  /** 기대 표준 출력(정해지면). 비어 있으면 Codex 채점만 */
  expect: string;
};

/** Codex 채점 결과 */
export type DrillGrade = {
  score: number;
  pass: boolean;
  feedback: string;
  /** 모르는 개념 (CONCEPTS 키) */
  weak: string[];
  /** 가장 중요한 교정 한 줄 */
  fix: string;
  next: GenTask[];
};
