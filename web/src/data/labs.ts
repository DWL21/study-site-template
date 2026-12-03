/*
 * 실습 문제(과목별로 채운다). 비워 두면 실습 메뉴가 숨겨진다.
 * 코드는 runner/ 의 일회용 Docker(gcc·bash, 네트워크 없음)에서 실행된다. 모범 풀이는 scripts/verify-labs.mts 로 검증.
 * C 코드 스타일: if/for/while 은 항상 중괄호(`if (...) {` 줄바꿈 본문 줄바꿈 `}`).
 */
import type { Lab } from "./labTypes";

const C = String.raw; // C 코드 안의 \n 이 그대로 남도록

export const LABS: Lab[] = [
  {
    id: "sample-sum",
    unit: "sample",
    title: "1부터 n까지 합 (예시)",
    level: 1,
    statement: "표준 입력으로 정수 n 이 들어온다. 1부터 n 까지의 합을 출력하라.",
    files: [
      {
        name: "main.c",
        content: C`#include <stdio.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 1;
    }
    /* TODO: 합을 구해 출력 */
    return 0;
}
`,
      },
    ],
    tests: [
      { name: "10", stdin: "10\n", check: { kind: "exact", out: "55" } },
      { name: "1", stdin: "1\n", check: { kind: "exact", out: "1" } },
    ],
    hints: ["`long sum = 0;` 에 for 로 더한다."],
    solution: C`#include <stdio.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 1;
    }
    long sum = 0;
    for (int i = 1; i <= n; i++) {
        sum += i;
    }
    printf("%ld\n", sum);
    return 0;
}
`,
  },
  {
    id: "sample-args",
    unit: "sample",
    title: "셸: 인자 세기 (예시)",
    level: 1,
    lang: "sh",
    statement: "인자 개수를 `count: N` 으로 출력하고, 인자를 한 줄에 하나씩 `- x` 로 출력하라.",
    files: [{ name: "main.sh", content: "#!/bin/bash\n# TODO\n" }],
    tests: [
      { name: "a b c", args: ["a", "b", "c"], check: { kind: "exact", out: "count: 3\n- a\n- b\n- c" } },
      { name: "인자 없음", args: [], check: { kind: "exact", out: "count: 0" } },
    ],
    hints: ["`$#` 과 `\"$@\"`."],
    solution: "#!/bin/bash\necho \"count: $#\"\nfor x in \"$@\"; do\n    echo \"- $x\"\ndone\n",
  },
];

export const LAB_BY_ID: Record<string, Lab> = Object.fromEntries(LABS.map((l) => [l.id, l]));
