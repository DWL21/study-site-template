/** 여러 줄 원고를 한 문자열로 (줄마다 따옴표 문자열이라 마크다운의 백틱을 그대로 쓸 수 있다) */
export const L = (...lines: string[]) => lines.join("\n");
