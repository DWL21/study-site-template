/*
 * 강의 원고와 문제의 형식. 한 강(Unit) = 오프닝 → 슬라이드 여러 장(설명·비유·함정·OX 체크) → 핵심 노트 → 실전 문제 스테이지.
 * body·notes 는 아주 작은 마크다운: 빈 줄로 문단, "- " 목록, `코드`, **굵게**, ``` 코드 block ```, "|" 표.
 */
export type Check = { q: string; answer: boolean; why: string };
export type Slide = { title: string; body: string; analogy?: string; trap?: string; check?: Check };
/** site.config.json 의 parts 키 (예: "start", "first", "second") */
export type Part = string;
export type Unit = {
  id: string;
  part: Part;
  no: number;
  title: string;
  subtitle: string;
  hook: string;
  slides: Slide[];
};

/** 객관식 보기: [보기 문자, '+'정답 | '-'오답, 보기 글, 해설] */
export type Option = [string, "+" | "-", string, string];

/** 객관식 (정답 개수 = '+' 보기 수) */
export type MCQ = {
  t: "mc";
  id: string;
  q: string;
  /** 제시 코드·출력 (선택) */
  x?: string;
  o: Option[];
  /** 정답을 가르는 기준 */
  p: string;
  /** 참고 (선택) */
  n?: string;
};

/** 서술·코드 해석 문제: 답을 쓰면 GPT 가 모범답안·채점 기준으로 채점한다 */
export type WQ = {
  t: "w";
  id: string;
  q: string;
  x?: string;
  /** 모범답안 (마크다운) */
  a: string;
  /** 채점 기준: 들어가야 할 핵심 요소 */
  r: string[];
  /** 짧게 답하는 문제(출력값·숫자 등)면 true → 입력창이 한 줄 */
  short?: boolean;
};

export type RawQuestion = MCQ | WQ;

export type UnitData = { unit: Unit; notes: string; questions: RawQuestion[] };
