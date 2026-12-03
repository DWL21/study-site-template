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
  examPresets: { mc: number; w: number; mins: number; label: string; desc: string }[];
  domain: string;
  zone: string;
  pagesProject: string;
  workerName: string;
  workersSubdomain: string;
  d1: { name: string; id: string };
  codexProxyUrl: string;
  /** 실습 코드 실행기 주소 (없으면 실습 모드에서 실행 불가) */
  runnerUrl?: string;
  /** 모의고사 화면에 보여 줄 시험 안내(교수님 공지 등, 선택) */
  examNote?: string;
  /** 강의·문제 콘텐츠를 둔 R2 버킷 */
  contentBucket?: string;
};

export const SITE = raw as unknown as SiteConfig;
/** localStorage 키 접두어 */
export const LS = `${SITE.id}.`;
