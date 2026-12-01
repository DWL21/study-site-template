import raw from "../../site.config.json";

/** 사이트별 설정은 루트 site.config.json 한 곳에서 (README·스킬 참고) */
export type SiteConfig = {
  id: string;
  title: string;
  brand: [string, string];
  eyebrow: string;
  hero: [string, string];
  heroSub: string;
  subject: string;
  termsHint: string;
  parts: Record<string, string>;
  passScore: number;
  examPresets: { n: number; mins: number; label: string; desc: string }[];
  domain: string;
  zone: string;
  pagesProject: string;
  workerName: string;
  workersSubdomain: string;
  d1: { name: string; id: string };
  codexProxyUrl: string;
};

export const SITE = raw as unknown as SiteConfig;
/** localStorage 키 접두어 */
export const LS = `${SITE.id}.`;
