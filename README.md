# 학습 사이트 템플릿

강의 자료로 **시험 대비 학습 사이트**를 만드는 템플릿. OCP 스터디(`ocp.simplyimg.com`)와 시스템프로그래밍 기말(`ssp.simplyimg.com`)이 이 구조다.

- 강의 슬라이드(비유·시험 함정·OX 체크) → 핵심 노트 → 실전 스테이지(5문제씩, 별 1~3개)
- 객관식 + **서술형/단답(GPT 채점, 10점 만점)**, 해설마다 **꼬리 질문**(Codex)
- 오답 노트(두 번 연속 맞히면 졸업), 실전 모의고사(시간 제한, 제출 후 일괄 채점)
- 입장 비밀번호 하나로 여러 기기 진도 자동 동기화(Worker + D1)

## 구조
| 경로 | 내용 |
| --- | --- |
| `site.config.json` | **사이트마다 바꾸는 설정**: 이름·문구·부 제목·채점 기준 점수·모의고사 프리셋·도메인·Cloudflare 이름·D1 |
| `web/src/data/units/NN-id.ts` | **강의 하나에 파일 하나** (슬라이드·노트·문제). 파일 이름 순서 = 강의 순서. 형식은 `web/src/data/types.ts` |
| `web/` | Vite + React 앱 → Cloudflare Pages |
| `worker/` | Hono Worker: 진도 동기화, 꼬리 질문, 서술형 채점 → 라우트 `<domain>/api/*` |
| `scripts/configure.mjs` | `site.config.json` → `worker/wrangler.toml`, `worker/schema.sql` 생성 |
| `scripts/extract_pdfs.py` | 강의 PDF → 텍스트(슬라이드 애니메이션 중복 제거) |
| `scripts/stub-proxy.mjs` | 로컬 테스트용 가짜 Codex 프록시 |
| `.claude/skills/study-site/` | **Claude Code 스킬**: 자료 읽기 → 강의·문제 쓰기 → 설정 → 로컬 확인 → 배포 절차 |

## 새 사이트 만들기
GitHub 에서 **Use this template** 으로 새 저장소를 만들거나 폴더에 받은 뒤, 강의 PDF 를 `ref/`(git 제외)에 넣고 Claude Code 에게:

> 기말 대비 사이트 만들어줘. ○○.simplyimg.com 으로 배포.

`study-site` 스킬이 절차를 안내한다. 손으로 할 때:

```bash
# 1. site.config.json 수정, units/ 에 강의 파일 작성 (01-sample.ts 가 본보기)
node scripts/configure.mjs
# 2. 로컬
cd worker && npm ci && printf 'SYNC_KEY=local-dev-key\nCODEX_PROXY_URL=http://127.0.0.1:8086/ask\nCODEX_PROXY_SECRET=local\n' > .dev.vars
npx wrangler d1 execute <d1.name> --local --file=schema.sql && npx wrangler dev        # :8787
node ../scripts/stub-proxy.mjs                                                       # :8086 (채점 흉내)
cd ../web && npm ci && npm run dev                                                    # :5181, 비밀번호 local-dev-key
# 3. 배포
cd ../worker && npx wrangler d1 execute <d1.name> --remote --file=schema.sql -y && npx wrangler deploy
npx wrangler secret put SYNC_KEY            # 입장 비밀번호
npx wrangler secret put CODEX_PROXY_SECRET  # 공용 Codex 프록시 비밀 (DWL21/oracle 의 .codex-proxy-secret)
cd ../web && npm run build && npx wrangler pages project create <pagesProject> --production-branch main
npx wrangler pages deploy dist --project-name <pagesProject> --branch main
```
커스텀 도메인: Pages 프로젝트 → Custom domains 에 `<domain>` 추가, DNS `<sub>` CNAME → `<pagesProject>.pages.dev` (proxied).

`main` 에 push 하면 `.github/workflows/deploy.yml` 이 바뀐 부분만 배포한다(저장소 시크릿 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` 가 있을 때만).

## 서술형 GPT 채점
`POST /api/grade` → Codex 프록시 → `{score, feedback, missing}`. `site.config.json` 의 `passScore`(기본 7) 이상이면 정답. 같은 답안은 브라우저에 캐시, 프록시가 바쁘면 재시도, 실패하면 "다시 채점 / 스스로 채점".

## 공용 인프라
- D1: 여러 사이트가 하나(`comhwal-cbt`)를 같이 쓰고 테이블은 `<id>_progress`, `<id>_qa`, `<id>_grades` 로 나뉜다.
- Codex 프록시: pahidc 의 `ocp-codex.simplyimg.com` (`DWL21/oracle` 의 `proxy/`).
