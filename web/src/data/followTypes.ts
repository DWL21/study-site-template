/*
 * 실습 따라하기(드릴)의 형식과 도우미. 실제 따라하기 목록은 content/follow.ts(git 제외, R2 배포). 강의 자료에 나온 핵심 코드 패턴을 단계별 설명과 함께 한 글자씩 따라 친다.
 * 단계(레벨) 1 = 전체가 보임, 2 = 핵심 호출이 빈칸, 3 = 설명만 보고 외워 쓰기.
 * head(헤더·shebang)는 미리 채워져 있고 치지 않는다.
 * 코드는 영문만(주석은 설명 칸에), 중괄호는 항상 `if (...) {` / `}` 형태.
 */
import type { LabFile, LabTest } from "./labTypes";

export type FollowStep = {
  /** 이 단계에서 무엇을 왜 쓰는지 (마크다운) */
  say: string;
  /** 이 단계에서 칠 코드 (끝에 줄바꿈 포함) */
  code: string;
  /** 2단계에서 가릴 핵심 토큰 */
  blanks?: string[];
};

export type Follow = {
  id: string;
  /** 강의 id */
  unit: string;
  title: string;
  lang?: "c" | "sh";
  /** 이어서 풀 실습 문제 id */
  lab?: string;
  intro: string;
  /** 미리 채워 두는 부분(헤더) — 치지 않는다 */
  head: string;
  steps: FollowStep[];
  tests: LabTest[];
  files?: LabFile[];
};

export const followCode = (f: Follow) => f.head + f.steps.map((s) => s.code).join("");

/** #include 줄들 + 빈 줄 */
export const H = (...hs: string[]) => hs.map((h) => `#include <${h}>\n`).join("") + "\n";
export const SH = "#!/bin/bash\n";
export const ro = (name: string, content: string): LabFile => ({ name, content, readonly: true });
