/*
 * 실습 따라하기(드릴, 과목별로 채운다). 강의 자료에 나온 핵심 코드 패턴을 단계별 설명과 함께 한 글자씩 따라 친다.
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
const H = (...hs: string[]) => hs.map((h) => `#include <${h}>\n`).join("") + "\n";
const SH = "#!/bin/bash\n";
export const ro = (name: string, content: string): LabFile => ({ name, content, readonly: true });

export const FOLLOWS: Follow[] = [
  {
    id: "f-sample-loop", unit: "sample", title: "반복문으로 합 구하기 (예시)", lab: "sample-sum",
    intro: "강의 자료의 핵심 코드를 단계별로 나눠 따라 치게 한다. 과목에 맞게 바꾸거나 지운다.",
    head: H("stdio.h"),
    steps: [
      { say: "입력을 받는다. `scanf` 는 성공한 개수를 돌려준다.", code: "int main(void) {\n    int n;\n    if (scanf(\"%d\", &n) != 1) {\n        return 1;\n    }\n", blanks: ["scanf", "&n"] },
      { say: "1부터 n 까지 더한다.", code: "    long sum = 0;\n    for (int i = 1; i <= n; i++) {\n        sum += i;\n    }\n", blanks: ["i <= n", "sum += i"] },
      { say: "출력.", code: "    printf(\"%ld\\n\", sum);\n    return 0;\n}\n" },
    ],
    tests: [{ name: "10", stdin: "10\n", check: { kind: "exact", out: "55" } }],
  },
  {
    id: "f-sample-sh", unit: "sample", title: "셸: 인자와 반복 (예시)", lang: "sh", lab: "sample-args",
    intro: "셸 스크립트도 같은 방식. 실행 인자: a b c",
    head: SH,
    steps: [
      { say: "`$#` 은 인자 개수.", code: "echo \"count: $#\"\n", blanks: ["$#"] },
      { say: "`\"$@\"` 로 인자를 하나씩.", code: "for x in \"$@\"; do\n    echo \"- $x\"\ndone\n", blanks: ["\"$@\"", "done"] },
    ],
    tests: [{ name: "a b c", args: ["a", "b", "c"], check: { kind: "exact", out: "count: 3\n- a\n- b\n- c" } }],
  },
];

export const FOLLOW_BY_ID: Record<string, Follow> = Object.fromEntries(FOLLOWS.map((f) => [f.id, f]));
