# 학습 사이트 템플릿

강의 자료로 **시험 대비 학습 사이트**를 만드는 템플릿. OCP 스터디(`ocp.simplyimg.com`)와 시스템프로그래밍 기말(`ssp.simplyimg.com`)이 이 구조다.

- 강의 슬라이드(비유·시험 함정·OX 체크) → 핵심 노트 → 스테이지(객관식 5문제씩 + 강의 끝 주관식 스테이지, 별 1~3개)
- 객관식(**"모두 고르시오"** 지원) + **서술형/단답(GPT 채점, 10점 만점)**, 해설마다 **꼬리 질문**(Codex)
- 오답 노트(두 번 연속 맞히면 졸업), 실전 모의고사(객관식 n + 주관식 m 구성, 시간 제한, 제출 후 일괄 채점)
- **객관식 N제 드릴**: 즉시 채점, 숙련도 낮은 주제 가중 출제, 자동 오답 노트(**푼 문제 수 기준 간격 복습**: 틀리면 바로가 아니라 몇 문제 뒤, 맞힐 때마다 간격이 로그 스케일로 넓어짐 — 약 4 → 12 → 36 → 108문제, 로그정규로 매번 조금씩 다름, 4번 연달아 맞히면 졸업. 난이도 선택 없음), 같은 유형이 연달아 나오지 않게 섞어 출제(interleaving), 계산 문제는 숫자만 바꾼 유사 문제로 무한 출제, "모르겠음"·꼬리 질문
- **실습 모드**(선택): VS Code 같은 화면(Monaco)에서 C·셸 코드를 짜고 서버의 일회용 Docker 에서 실행·채점, 모범 풀이 파일
- **따라하기 드릴**(선택): 강의 핵심 코드를 단계별 설명과 함께 한 글자씩 — 따라 쓰기 → 빈칸 → 외워 쓰기, 다 치면 실제 실행
- **실습 드릴**(선택): 제출하면 바로 다음 문제, 실행·Codex 채점은 백그라운드. 모르는 개념을 겨냥한 문제(AI 생성·따라하기)가 재생목록에 자동으로 들어가고, 재생목록은 유튜브처럼 편집
- 입장 비밀번호 하나로 여러 기기 진도 자동 동기화(Worker + D1)

> **강의·문제는 GitHub 에 두지 않는다.** 강의 원고·문제는 강의 자료를 바탕으로 쓴 것이라 `content/`(git 제외)에 쓰고, `scripts/content.mjs` 로 묶어 **Cloudflare R2** 에 올린다. 앱은 입장(비밀번호) 뒤 Worker `/api/content` 로 받아 실행하므로 앱 번들·저장소에는 콘텐츠가 없다. 이 템플릿에는 샘플(`content.example/`)만 있다. 설계는 [`docs/DESIGN.md`](docs/DESIGN.md).

## 구조
| 경로 | 내용 |
| --- | --- |
| `site.config.json` | **사이트마다 바꾸는 설정**: 이름·문구·부 제목·채점 기준 점수·모의고사 프리셋(`mc`+`w`)·도메인·Cloudflare 이름·D1·실행기 주소(`runnerUrl`)·콘텐츠 R2 버킷(`contentBucket`) |
| `content/` (**git 제외**, R2 배포) | 과목 콘텐츠. 처음엔 `cp -r content.example content` 후 바꾼다 |
| `content/units/NN-id.ts` | **강의 하나에 파일 하나** (슬라이드·노트·문제). 파일 이름 순서 = 강의 순서. 형식은 `web/src/data/types.ts` |
| `content/extraMc.ts` | 강의 파일과 따로 관리하는 보강 객관식(강의 id → 문제) |
| `content/gens.ts` | N제 계산 문제 생성기(seed 로 재현, 흔한 실수로 오답 보기, 틀은 `web/src/drill/genkit.ts`). 비워 두면 강의 객관식만 |
| `content/labs.ts` | 실습 문제(C/셸, 테스트·힌트·모범 풀이). 비워 두면 실습 메뉴가 숨겨진다 |
| `content/follow.ts` | 따라하기(헤더는 미리 채움, 단계별 설명·빈칸 토큰·기대 출력, 도우미는 `web/src/data/followTypes.ts`) |
| `content/meta.ts` | 시험 안내 `examNote`(교수님 공지 요약, 모의고사 화면) — 강의 관련 문구라 콘텐츠에 둔다 |
| `content.example/` | 샘플 콘텐츠(git 포함). 형식 본보기 |
| `scripts/content.mjs` | `content/` → 타입 검사 → ESM 한 파일로 묶기 → R2 업로드(`--local`/`--remote`, 운영 업로드 때 원본 백업). `--pull-src` 로 백업 복원 |
| `web/src/drill/concepts.ts` | 실습 드릴 개념 태그(Codex 가 약점을 이 키로 진단) |
| `runner/` | 실습 코드 실행기: Node 서버 + 일회용 Docker(gcc·bash, 네트워크 없음, 메모리·PID·시간 제한) + 설치 스크립트 |
| `scripts/verify-labs.mts`, `scripts/verify-follow.mts` | 모범 풀이·따라하기 코드를 실행기로 돌려 검증 |
| `web/` | Vite + React 앱 → Cloudflare Pages |
| `worker/` | Hono Worker: 콘텐츠(`/api/content`, R2 `CONTENT`), 진도 동기화, 꼬리 질문, 서술형 채점, 실행기 프록시(`/api/run`), 실습 드릴 채점·다음 문제 생성(`/api/drill`) → 라우트 `<domain>/api/*` |
| `scripts/configure.mjs` | `site.config.json` → `worker/wrangler.toml`(R2 바인딩 포함), `worker/schema.sql` 생성 |
| `scripts/extract_pdfs.py` | 강의 PDF → 텍스트(슬라이드 애니메이션 중복 제거) |
| `scripts/stub-proxy.mjs` | 로컬 테스트용 가짜 Codex 프록시 |
| `docs/DESIGN.md` | 설계 문서(아키텍처·콘텐츠 파이프라인·동기화·N제·실습·보안) |
| `.claude/skills/study-site/` | **Claude Code 스킬**: 자료 읽기 → 강의·문제 쓰기 → 설정 → 로컬 확인 → 배포 절차 |

## 새 사이트 만들기
GitHub 에서 **Use this template** 으로 새 저장소를 만들거나 폴더에 받은 뒤, 강의 PDF 를 `ref/`(git 제외)에 넣고 Claude Code 에게:

> 기말 대비 사이트 만들어줘. ○○.simplyimg.com 으로 배포.

`study-site` 스킬이 절차를 안내한다. 손으로 할 때:

```bash
# 1. 설정과 콘텐츠: site.config.json 수정, content/ 에 강의 작성 (content.example/units/01-sample.ts 가 본보기)
cp -r content.example content            # content/ 는 git 제외 — 강의·문제는 GitHub 에 올리지 않는다
node scripts/configure.mjs
cd web && npm ci && cd ..                # content.mjs 가 web 의 tsc·rolldown 을 쓴다
node scripts/content.mjs                 # 타입 검사 + 묶기만 (content/dist/content.js)
# 2. 로컬
cd worker && npm ci && printf 'SYNC_KEY=local-dev-key\nCODEX_PROXY_URL=http://127.0.0.1:8086/ask\nCODEX_PROXY_SECRET=local\nRUNNER_URL=http://127.0.0.1:8087/run\nRUNNER_SECRET=local\n' > .dev.vars
npx wrangler d1 execute <d1.name> --local --file=schema.sql
cd .. && node scripts/content.mjs --local                                             # 로컬 R2 에 콘텐츠
cd worker && npx wrangler dev                                                         # :8787
node ../scripts/stub-proxy.mjs                                                        # :8086 (채점 흉내)
cd ../web && npm run dev                                                              # :5181, 비밀번호 local-dev-key
# 콘텐츠를 고치면 node scripts/content.mjs --local 후 새로고침
# 3. 배포
npx wrangler r2 bucket create <contentBucket>   # 버킷이 없을 때 한 번 (여러 사이트가 <id>/ 접두어로 같이 써도 된다)
node scripts/content.mjs --remote               # 콘텐츠 → R2 (+ 원본 TS 백업 <id>/content-src.tar.gz)
cd worker && npx wrangler d1 execute <d1.name> --remote --file=schema.sql -y && npx wrangler deploy
npx wrangler secret put SYNC_KEY            # 입장 비밀번호
npx wrangler secret put CODEX_PROXY_SECRET  # 공용 Codex 프록시 비밀 (DWL21/oracle 의 .codex-proxy-secret)
npx wrangler secret put RUNNER_SECRET       # 실습 모드를 쓸 때만
cd ../web && npm run build && npx wrangler pages project create <pagesProject> --production-branch main
npx wrangler pages deploy dist --project-name <pagesProject> --branch main
```
커스텀 도메인: Pages 프로젝트 → Custom domains 에 `<domain>` 추가, DNS `<sub>` CNAME → `<pagesProject>.pages.dev` (proxied).

`main` 에 push 하면 `.github/workflows/deploy.yml` 이 바뀐 부분(Worker·Pages)만 배포한다(저장소 시크릿 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` 가 있을 때만). 콘텐츠는 git 에 없으므로 `node scripts/content.mjs --remote` 로 따로 올린다 — 콘텐츠만 바꿨으면 이것만 하면 되고 앱 재배포는 필요 없다.

새 컴퓨터에서는 `node scripts/content.mjs --pull-src` 로 R2 의 원본 백업을 `content/` 에 복원한다(wrangler 로그인 필요).

## 서술형 GPT 채점
`POST /api/grade` → Codex 프록시 → `{score, feedback, missing}`. `site.config.json` 의 `passScore`(기본 7) 이상이면 정답. 같은 답안은 브라우저에 캐시, 프록시가 바쁘면 재시도, 실패하면 "다시 채점 / 스스로 채점".

## 실습 모드 (선택)
실행기가 없으면 실습 메뉴는 보여도 실행이 안 된다. `content/labs.ts`·`content/follow.ts` 를 비우면 메뉴가 숨겨진다.
```bash
# Docker·cloudflared 가 있는 서버에 (site.config.json 의 runnerUrl 호스트로 Tunnel ingress·DNS 자동 추가)
openssl rand -hex 24 > .runner-secret                       # git 제외
HOST=<ssh 호스트> RUNNER_SECRET=$(cat .runner-secret) ./runner/install.sh
cd worker && npx wrangler secret put RUNNER_SECRET < ../.runner-secret
# 검증: 모든 모범 풀이는 통과, 시작 코드는 실패해야 한다
RUNNER=<runnerUrl> RUNNER_SECRET=$(cat .runner-secret) npx --yes tsx scripts/verify-labs.mts
RUNNER=<runnerUrl> RUNNER_SECRET=$(cat .runner-secret) npx --yes tsx scripts/verify-follow.mts
```
실행마다 새 컨테이너: `--network none --memory 256m --pids-limit 64 --cpus 1 --read-only --cap-drop ALL`, uid 10001, 시간 제한(기본 3초). 동시 2개, 대기 8개.

## 공용 인프라
- R2: 콘텐츠 버킷(`contentBucket`)도 여러 사이트가 같이 쓰고 객체 키가 `<id>/content.js` 로 나뉜다.
- D1: 여러 사이트가 하나(`comhwal-cbt`)를 같이 쓰고 테이블은 `<id>_progress`, `<id>_qa`, `<id>_grades` 로 나뉜다.
- Codex 프록시: `ocp-codex.simplyimg.com` (`DWL21/oracle` 의 `proxy/`). 모델은 사이트에서 고른다(꼬리 질문 창의 모델 선택).
