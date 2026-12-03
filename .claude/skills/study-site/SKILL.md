---
name: study-site
description: 강의 자료(PDF·노트)로 시험 대비 학습 사이트(강의 슬라이드·핵심 노트·객관식/서술형 스테이지·GPT 채점·오답 노트·모의고사·객관식 N제·코드 실습/따라하기/실습 드릴)를 이 템플릿 위에 만들고 Cloudflare(<sub>.simplyimg.com)에 배포한다. "기말/중간 대비 사이트 만들어줘", "이 PDF로 공부 사이트", "ocp/ssp 처럼 만들어줘" 같은 요청에 쓴다.
---

# 학습 사이트 만들기

이 저장소는 템플릿이다.

> **규칙: 강의·문제(콘텐츠)는 GitHub 에 두지 않는다.** 콘텐츠는 `content/`(git 제외)에 쓰고 `node scripts/content.mjs --remote` 로 Cloudflare R2(`<contentBucket>/<id>/content.js`, 원본 TS 백업 `content-src.tar.gz`)에 올린다. 앱은 입장 뒤 Worker `/api/content` 로 받는다. 사이트 저장소를 공개 GitHub 에 올려도 소스 코드만 올라가게 하고, 커밋 전에 `git status` 로 `content/`·`ref/`·비밀 파일이 빠졌는지 확인한다. 이 템플릿 저장소에는 샘플(`content.example/`)만 둔다.

**사이트마다 바뀌는 것**:
1. `site.config.json` — 이름·문구·도메인·Cloudflare 프로젝트 이름·D1·채점 기준 점수·모의고사 구성·실행기 주소·콘텐츠 버킷(`contentBucket`)
2. `content/units/NN-id.ts` — 강의 하나에 파일 하나 (슬라이드·노트·문제). 시작은 `cp -r content.example content`
3. `content/meta.ts` — 시험 안내 `examNote`(교수님 공지 요약)
4. (선택) `content/extraMc.ts` 보강 객관식, `content/gens.ts` N제 계산 생성기
5. (선택, 코드 과목) `content/labs.ts` 실습, `content/follow.ts` 따라하기, `web/src/drill/concepts.ts` 개념 태그(콘텐츠가 아니라 개념 키라 소스에 둔다)

나머지(React 앱, Worker API, 콘텐츠 로더, 동기화, 꼬리 질문, GPT 채점, N제(푼 문제 수 기준 오답 복습)·실습 드릴 엔진, 실행기, 배포 workflow)는 손대지 않는다. 콘텐츠 파일은 틀(`web/src/data/types.ts`·`labTypes.ts`·`followTypes.ts`·`md.ts`, `web/src/drill/genkit.ts`)만 import 한다. 샘플(`01-sample.ts`, `sample-*`, `f-sample-*`, `g-twos`)은 지우고 과목 것으로 바꾼다.

## 0. 먼저 물어볼 것 (AskUserQuestion, 한 번에)
- 시험 범위 (전범위 / 중간 이후 / 특정 강의)
- 문제 형식 (객관식 위주 / 서술+코드 해석 / 섞어서) — 서술형이 있으면 GPT 채점이 붙는다
- 서브도메인 (예: `ssp.simplyimg.com`) — 사용자가 이미 말했으면 묻지 않는다
- 시험 구성(객관식 몇 + 주관식 몇, "모두 고르시오" 여부) — 모르면 자료·공지에서 찾고, `examPresets`·`examNote` 에 반영
- 코드 실습이 필요한 과목인가 (C·셸) — 그렇다면 실습/따라하기/실습 드릴까지

자료 위치는 보통 작업 폴더의 `ref/` (PDF). 자료는 **git 에 올리지 않는다** (`.gitignore` 의 `ref/`).

## 1. 자료 읽기
```bash
python3 -I scripts/extract_pdfs.py ref/ <scratchpad>/txt
```
- 애니메이션 중복을 걷어 낸 텍스트가 나온다. 전부 읽는다(강의 하나도 건너뛰지 않기).
- 그림으로만 된 핵심 슬라이드(코드 예제, 다이어그램)는 페이지를 찾아 이미지로 확인:
  `pdftotext -f N -l N file.pdf - | grep -q 키워드` 로 페이지 찾기 → `pdftoppm -r 40 -png -f N -l N file.pdf out` → 여러 장을 PIL 로 한 장에 이어 붙여 Read.
- 과제 PDF 는 해당 주제 강의에 녹여 문제로 만든다.

## 2. 강의 구성 정하기
- PDF 여러 개를 주제별로 묶어 10~14강 + `00-tip`(오리엔테이션: 과목 큰 그림, 자주 나오는 유형, 서술형 쓰는 법, 사용법).
- 부(part)는 2~3개. 키 이름은 자유(`start`, `first`, `second` …), 제목은 `site.config.json` 의 `parts` 에. 순서도 거기 순서.
- 파일 이름 `content/units/NN-id.ts` 의 NN 순서가 강의 순서. `unit.no` 도 NN 과 맞춘다. id 는 짧은 영문(`proc`, `vm`).

## 3. 강의 파일 쓰기 (`content.example/units/01-sample.ts` 를 본보기로)
형식은 `web/src/data/types.ts`(import 경로 `../../web/src/data/types`). 여러 줄 원고는 `L("줄", "줄")` (백틱을 그대로 쓰려고 따옴표 문자열).

**슬라이드 (강의당 7~11장)**
- 자료의 내용을 **빠짐없이**, 자료의 용어 그대로. 자료에 없는 걸 지어내지 않는다(설명용 예시는 OK).
- `body`: 짧은 문단 + 목록 + 표 + 코드. 표 셀 안의 `|` 는 `\\|`.
- `analogy`(비유), `trap`(시험 함정)은 필요한 장에만. `check`(OX)는 절반 이상의 장에, `why` 에 이유까지.
- `hook`: 강의 첫 화면의 한두 문장. 왜 이걸 배우는지.

**핵심 노트 `notes`**: `## 제목` + 목록·표로 강의 전체를 한 장에. 시험 전날 이것만 봐도 되게.

**문제 (강의당 9~12개 이상. 객관식은 5개씩 스테이지, 주관식은 강의 끝 "주관식 스테이지" 하나)**
- 객관식 `t: "mc"`: 보기마다 해설. 정답이 여러 개면 문제에 "**모두** 고르시오". `p` = 정답을 가르는 한 줄 기준.
- 서술형 `t: "w"`: `a` 모범답안(결론 → 메커니즘 → 용어), `r` 채점 기준 2~4개(GPT 가 이걸로 10점 채점). 출력값·숫자처럼 짧으면 `short: true`.
- 비율은 사용자가 고른 형식대로. 서술+코드 해석이면 대략 객관식 6 : 서술/단답 4, 코드 추적(출력 예측) 문제를 강의마다 1~2개.
- 문제 id 는 사이트 안에서 겹치지 않게 강의별 접두어(`p1`, `v3` …).
- 모든 문장은 한국어, 용어·함수 이름은 원어.

## 3-1. 객관식 보강·N제 (객관식 위주 시험이면 꼭)
- 강의 노트·녹취에서 자주 나오는 부분을 `content/extraMc.ts` 에 객관식으로 더한다("**모두** 고르시오" 포함). 강의 id 별로.
- 계산형 단골(주소 변환·크기 계산·출력 횟수 …)은 `content/gens.ts` 에 생성기로(틀은 `web/src/drill/genkit.ts`): 넘겨받은 `r`(rng)로 값을 뽑고, `build(정답, 해설, [[오답, 왜 틀렸나]…], fallback)` 로 서로 다른 보기 4개. 오답은 **흔한 실수**로.
- 생성기는 반드시 퍼징: 주제마다 seed 수천 개로 보기 4개·서로 다름·정답 1개·NaN 없음 확인.

## 3-2. 코드 실습 (선택)
- `content/labs.ts`: 강의 순서대로 문제(C 는 main.c, 셸은 `lang: "sh"` + main.sh). 테스트는 stdout 비교(exact/sorted/contains/regex)·종료 코드·만들어져야 하는 파일. 시작 코드는 TODO 뼈대, 모범 풀이는 `solution`.
- `content/follow.ts`: 강의 자료에 나온 **핵심 코드 패턴을 빠짐없이** 하나씩. `head`(헤더·shebang, 치지 않음) + 단계별 `say`·`code`·`blanks`. 코드는 영문만(주석은 설명 칸에), 출력은 항상 같게.
- C 코드 스타일(모범 풀이·따라하기·AI 생성 모두): if/for/while 은 **항상 중괄호** — `if (...) {` 줄바꿈 본문 줄바꿈 `}`.
- `concepts.ts`: 실습 드릴이 쓸 개념 키와 실습·따라하기 → 개념 매핑.
- 실행기 설치·검증은 README "실습 모드". 검증 스크립트에서 모범 풀이 전부 통과(경고 없이), 시작 코드 전부 실패여야 한다.

## 4. 설정
`site.config.json` 을 채운다 (`id` 는 영문 소문자: D1 테이블·localStorage 접두어).
- `subject`: 꼬리 질문·채점 프롬프트에 들어가는 과목 설명 ("○○대 '과목명'(주제들…) 기말고사")
- `termsHint`: 답변 용어 규칙
- `pagesProject` / `workerName`: 보통 `<id>-study` / `<id>-study-api`
- `d1`: 기존 공용 D1(`comhwal-cbt`)을 그대로 쓴다. 테이블 접두어로 분리된다.
- `codexProxyUrl`: 공용 Codex 프록시 그대로
- `examPresets`: `{ mc, w, mins, label, desc }` — 실제 시험 구성과 같은 프리셋을 하나 둔다
- `contentBucket`: 콘텐츠 R2 버킷(공용 버킷이면 그대로, 키가 `<id>/` 로 나뉜다)
- 시험 안내(교수님 공지 요약)는 `content/meta.ts` 의 `examNote` 에(강의 관련 문구라 콘텐츠로). `site.config.json` 의 `examNote` 는 비워 둔다
- `runnerUrl`: 실습 실행기 공개 주소(`https://<id>-runner.<zone>/run`), 실습이 없으면 ""

그다음:
```bash
node scripts/configure.mjs        # worker/wrangler.toml(R2 바인딩 포함), worker/schema.sql 생성
cd web && npm ci && npx tsc -b && npm run build
cd ../worker && npm ci && npx tsc --noEmit
cd .. && node scripts/content.mjs # 콘텐츠 타입 검사 + 묶기 (content/dist/content.js)
```

## 5. 로컬 확인 (Browser pane)
```bash
cd worker && printf 'SYNC_KEY=local-dev-key\nCODEX_PROXY_URL=http://127.0.0.1:8086/ask\nCODEX_PROXY_SECRET=local\n' > .dev.vars
npx wrangler d1 execute <d1.name> --local --file=schema.sql
cd .. && node scripts/content.mjs --local                                       # 로컬 R2 에 콘텐츠
cd worker && npx wrangler dev                                                   # 백그라운드
```
- 콘텐츠를 고치면 `node scripts/content.mjs --local` 후 새로고침(앱 재빌드 불필요).
- 채점은 `scripts/stub-proxy.mjs` 를 백그라운드로 띄우면(:8086) 고정 점수로 흐름만 확인할 수 있다.
- `.claude/launch.json` 의 web 설정으로 preview_start → 비밀번호 `local-dev-key` → 홈, 강의(표·코드), 노트, `/q/<서술형 id>` 채점, 모의고사 제출까지 확인. 콘솔 에러 없는지.

## 6. 배포 (wrangler 는 사용자 계정으로 로그인돼 있음)
```bash
npx wrangler r2 bucket list | grep -q <contentBucket> || npx wrangler r2 bucket create <contentBucket>
node scripts/content.mjs --remote   # 콘텐츠 → R2 (+ 원본 백업). 콘텐츠만 바꿨을 땐 이것만
cd worker
npx wrangler d1 execute <d1.name> --remote --file=schema.sql -y
npx wrangler deploy
openssl rand -base64 18 | tr -d '/+=' | cut -c1-16 > ../.sync-key   # 입장 비밀번호 (git 제외)
npx wrangler secret put SYNC_KEY < ../.sync-key
cd ../web && npm run build
npx wrangler pages project create <pagesProject> --production-branch main
npx wrangler pages deploy dist --project-name <pagesProject> --branch main --commit-dirty=true
```
- **CODEX_PROXY_SECRET** 은 다른 프로젝트의 비밀 파일이라 직접 읽지 말고 사용자에게 명령을 건넨다:
  `cd worker && npx wrangler secret put CODEX_PROXY_SECRET < <oracle 저장소>/.codex-proxy-secret`
  넣기 전까지 서술형은 "채점 실패 → 다시 채점/스스로 채점"으로 동작한다.
- **커스텀 도메인**: `T=$(npx wrangler auth token | tail -1)` 로 Pages 도메인 API 에 등록
  (`POST /accounts/<acc>/pages/projects/<pagesProject>/domains {"name": "<domain>"}`).
  wrangler 토큰엔 DNS 권한이 없으므로 **CNAME `<sub>` → `<pagesProject>.pages.dev` (proxied)** 은 사용자에게 대시보드에서 추가해 달라고 한다.
- 확인: `curl https://<workerName>.<workersSubdomain>.workers.dev/api/health`, 비밀번호로 `/api/progress?rev=0` 200, `/api/content` 200(비밀번호 없으면 401), `https://<pagesProject>.pages.dev` 제목.

- 실습을 쓰면: 실행기 설치(`runner/install.sh`)는 공용 서버에 손대는 일이라 사용자에게 명령을 건네고, `RUNNER_SECRET` 은 `.runner-secret`(git 제외)에서 Worker secret 으로.

## 7. 마무리
- 사용자에게: 접속 주소, 비밀번호 위치(`.sync-key`), 직접 해야 할 것(CNAME, CODEX_PROXY_SECRET)만 짧게.
- 사이트 저장소는 사용자가 원할 때 GitHub 에 올린다. `content/`·`ref/` 는 git 제외라 **소스 코드만** 올라간다 — 강의·문제는 R2 에만 있다(원본 백업도 R2). push 전에 모든 커밋에 콘텐츠·비밀값이 없는지 확인한다. 새 컴퓨터에서는 `node scripts/content.mjs --pull-src` 로 복원.
- 이 템플릿 저장소에는 **샘플 콘텐츠(`content.example/`)만** 둔다.
