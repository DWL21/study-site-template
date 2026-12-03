/*
 * 객관식 N제용 계산 문제 생성기(과목별로 채운다, git 제외 · R2 배포). 비워 두면 N제는 강의 객관식만으로 돈다.
 * 틀(난수·보기 만들기·타입)은 web/src/drill/genkit.ts. 같은 seed 면 같은 문제가 나온다(오답 복습 때 그대로 다시 낼 수 있게).
 * 오답 보기는 자주 하는 실수(끝 padding 빠뜨림, 바이트/원소 혼동, 16진수·10진수 혼동 …)로 만든다.
 */
import { build, type GenQ, type GenTopic, type Rng } from "../web/src/drill/genkit";

/* ───────────── 예시: 과목에 맞게 바꾸거나 지운다 ───────────── */

/** 예시 — 2의 보수 읽기. 오답 보기는 자주 하는 실수로 만든다. */
function twos(r: Rng): GenQ {
  const w = r.pick([4, 8]);
  const raw = r.int(2 ** (w - 1), 2 ** w - 1);
  const signed = raw - 2 ** w;
  const bin = raw.toString(2).padStart(w, "0");
  const opts = build(String(signed), `MSB 가중치 -2^${w - 1}: ${raw} - ${2 ** w} = ${signed}.`, [
    [String(raw), "unsigned 로 읽었습니다."],
    [String(-((~raw) & (2 ** w - 1))), "1의 보수로 읽었습니다."],
    [String(-(raw - 2 ** (w - 1))), "부호 비트만 떼고 읽었습니다(sign-magnitude)."],
  ], () => [String(signed + r.pick([1, -1, 2])), "계산 실수입니다."]);
  return { q: `${w}비트 **2의 보수**로 \`${bin}\` 가 나타내는 10진수 값은?`, opts, p: "MSB 가중치는 -2^(w-1)." };
}

/* ───────────── 주제 목록 ───────────── */

/** unit 은 강의 id(units/NN-id.ts 의 id), freq 는 시험 빈도(1~3, 높을수록 자주 출제) */
export const GEN_TOPICS: GenTopic[] = [
  { id: "g-twos", name: "2의 보수 (예시)", unit: "sample", freq: 2, gen: twos },
];
