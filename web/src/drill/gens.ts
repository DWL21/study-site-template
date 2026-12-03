/*
 * 객관식 N제용 계산 문제 생성기(과목별로 채운다). 비워 두면 N제는 강의 객관식만으로 돈다. 같은 seed 면 같은 문제가 나온다(오답 복습 때 그대로 다시 낼 수 있게).
 * 오답 보기는 자주 하는 실수(끝 padding 빠뜨림, 바이트/원소 혼동, 16진수·10진수 혼동 …)로 만든다.
 */

export type Rng = {
  next: () => number;
  int: (a: number, b: number) => number;
  pick: <T>(a: readonly T[]) => T;
  shuffle: <T>(a: T[]) => T[];
};

export function rng(seed: number): Rng {
  let t = seed >>> 0;
  const next = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const int = (a: number, b: number) => a + Math.floor(next() * (b - a + 1));
  const pick = <T,>(a: readonly T[]) => a[Math.floor(next() * a.length)];
  const shuffle = <T,>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  return { next, int, pick, shuffle };
}

export type GenOpt = { text: string; ok: boolean; why: string };
export type GenQ = { q: string; x?: string; opts: GenOpt[]; p: string };


/** 정답 하나 + 오답 후보들 → 서로 다른 보기 4개(부족하면 fallback 으로 채움) */
function build(correct: string, why: string, wrongs: [string, string][], fallback: () => [string, string], n = 4): GenOpt[] {
  const out: GenOpt[] = [{ text: correct, ok: true, why }];
  const seen = new Set([correct]);
  for (const [t, w] of wrongs) {
    if (out.length >= n) break;
    if (!seen.has(t)) { seen.add(t); out.push({ text: t, ok: false, why: w }); }
  }
  for (let k = 0; out.length < n && k < 50; k++) {
    const [t, w] = fallback();
    if (!seen.has(t)) { seen.add(t); out.push({ text: t, ok: false, why: w }); }
  }
  return out;
}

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
export type GenTopic = { id: string; name: string; unit: string; freq: 1 | 2 | 3; gen: (r: Rng) => GenQ };

export const GEN_TOPICS: GenTopic[] = [
  { id: "g-twos", name: "2의 보수 (예시)", unit: "sample", freq: 2, gen: twos },
];
export const GEN_BY_ID: Record<string, GenTopic> = Object.fromEntries(GEN_TOPICS.map((t) => [t.id, t]));
