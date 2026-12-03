/*
 * 실습 모드 문제 형식. 코드는 pahidc 의 일회용 Docker(gcc, 네트워크 없음)에서 컴파일·실행된다.
 * gcc -std=gnu11 -O2 -Wall -pthread main.c
 */
export type LabCheck =
  /** 표준 출력이 정확히 같아야 (줄 끝 공백·마지막 빈 줄은 무시) */
  | { kind: "exact"; out: string }
  /** 줄 순서와 무관하게 같은 줄들 (fork·스레드처럼 순서가 정해지지 않는 출력) */
  | { kind: "sorted"; out: string }
  /** 이 문자열들이 모두 들어 있어야 */
  | { kind: "contains"; out: string[] }
  /** 정규식에 맞아야 */
  | { kind: "regex"; out: string };

export type LabTest = {
  name: string;
  stdin?: string;
  args?: string[];
  check: LabCheck;
  /** 종료 코드 (기본 0) */
  exit?: number;
  /** 실행 후 작업 폴더에 있어야 하는 파일 (리다이렉션 실습) */
  files?: string[];
};

export type LabFile = { name: string; content: string; readonly?: boolean };

export type Lab = {
  id: string;
  /** 관련 강의 id (lessons 의 unit.id) */
  unit: string;
  title: string;
  level: 1 | 2 | 3;
  /** 문제 설명 (마크다운) */
  statement: string;
  /** 언어: "c"(gcc, 기본) 또는 "sh"(bash 셸 스크립트, 첫 파일이 main.sh) */
  lang?: "c" | "sh";
  /** 첫 파일이 main.c(또는 main.sh), 그 밖의 파일은 입력 파일(보통 읽기 전용) */
  files: LabFile[];
  tests: LabTest[];
  hints: string[];
  /** 모범 풀이 (main.c 또는 main.sh) */
  solution: string;
  /** 실행 시간 제한(초, 기본 3) */
  timeout?: number;
};
