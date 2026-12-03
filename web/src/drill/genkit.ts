/*
 * 객관식 N제 계산 문제 생성기의 틀(난수·보기 만들기·타입). 실제 생성기(문제)는 content/gens.ts — git 에 없고 R2 로 배포된다.
 * 같은 seed 면 같은 문제가 나온다(오답 복습 때 그대로 다시 낼 수 있게).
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

export const hex = (n: number, w = 0) => "0x" + n.toString(16).toUpperCase().padStart(w, "0");
export const log2 = (n: number) => Math.round(Math.log2(n));
export const sizeStr = (b: number) => (b >= 2 ** 30 ? `${b / 2 ** 30}GB` : b >= 2 ** 20 ? `${b / 2 ** 20}MB` : b >= 1024 ? `${b / 1024}KB` : `${b}B`);

/** 정답 하나 + 오답 후보들 → 서로 다른 보기 4개(부족하면 fallback 으로 채움) */
export function build(correct: string, why: string, wrongs: [string, string][], fallback: () => [string, string], n = 4): GenOpt[] {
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

/** unit 은 강의 id, freq 는 시험 빈도(1~3) */
export type GenTopic = { id: string; name: string; unit: string; freq: 1 | 2 | 3; gen: (r: Rng) => GenQ };
