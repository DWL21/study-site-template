---
name: study-site
description: 강의 자료(PDF·노트)로 시험 대비 학습 사이트(강의 슬라이드·핵심 노트·객관식/서술형 스테이지·GPT 채점·오답 노트·모의고사)를 이 템플릿 위에 만들고 Cloudflare(<sub>.simplyimg.com)에 배포한다. "기말/중간 대비 사이트 만들어줘", "이 PDF로 공부 사이트", "ocp/ssp 처럼 만들어줘" 같은 요청에 쓴다.
---

# 학습 사이트 만들기

이 저장소는 템플릿이다. **사이트마다 바뀌는 것은 두 곳뿐**:
1. `site.config.json` — 이름·문구·도메인·Cloudflare 프로젝트 이름·D1·채점 기준 점수
2. `web/src/data/units/NN-id.ts` — 강의 하나에 파일 하나 (슬라이드·노트·문제)

나머지(React 앱, Worker API, 동기화, 꼬리 질문, GPT 채점, 배포 workflow)는 손대지 않는다.

## 0. 먼저 물어볼 것 (AskUserQuestion, 한 번에)
- 시험 범위 (전범위 / 중간 이후 / 특정 강의)
- 문제 형식 (객관식 위주 / 서술+코드 해석 / 섞어서) — 서술형이 있으면 GPT 채점이 붙는다
- 서브도메인 (예: `ssp.simplyimg.com`) — 사용자가 이미 말했으면 묻지 않는다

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
- 파일 이름 `NN-id.ts` 의 NN 순서가 강의 순서. `unit.no` 도 NN 과 맞춘다. id 는 짧은 영문(`proc`, `vm`).

## 3. 강의 파일 쓰기 (`web/src/data/units/01-sample.ts` 를 본보기로)
형식은 `web/src/data/types.ts`. 여러 줄 원고는 `L("줄", "줄")` (백틱을 그대로 쓰려고 따옴표 문자열).

**슬라이드 (강의당 7~11장)**
- 자료의 내용을 **빠짐없이**, 자료의 용어 그대로. 자료에 없는 걸 지어내지 않는다(설명용 예시는 OK).
- `body`: 짧은 문단 + 목록 + 표 + 코드. 표 셀 안의 `|` 는 `\\|`.
- `analogy`(비유), `trap`(시험 함정)은 필요한 장에만. `check`(OX)는 절반 이상의 장에, `why` 에 이유까지.
- `hook`: 강의 첫 화면의 한두 문장. 왜 이걸 배우는지.

**핵심 노트 `notes`**: `## 제목` + 목록·표로 강의 전체를 한 장에. 시험 전날 이것만 봐도 되게.

**문제 (강의당 9~12개, 5개씩 스테이지가 된다)**
- 객관식 `t: "mc"`: 보기마다 해설. 정답이 여러 개면 문제에 "**모두** 고르시오". `p` = 정답을 가르는 한 줄 기준.
- 서술형 `t: "w"`: `a` 모범답안(결론 → 메커니즘 → 용어), `r` 채점 기준 2~4개(GPT 가 이걸로 10점 채점). 출력값·숫자처럼 짧으면 `short: true`.
- 비율은 사용자가 고른 형식대로. 서술+코드 해석이면 대략 객관식 6 : 서술/단답 4, 코드 추적(출력 예측) 문제를 강의마다 1~2개.
- 문제 id 는 사이트 안에서 겹치지 않게 강의별 접두어(`p1`, `v3` …).
- 모든 문장은 한국어, 용어·함수 이름은 원어.

## 4. 설정
`site.config.json` 을 채운다 (`id` 는 영문 소문자: D1 테이블·localStorage 접두어).
- `subject`: 꼬리 질문·채점 프롬프트에 들어가는 과목 설명 ("○○대 '과목명'(주제들…) 기말고사")
- `termsHint`: 답변 용어 규칙
- `pagesProject` / `workerName`: 보통 `<id>-study` / `<id>-study-api`
- `d1`: 기존 공용 D1(`comhwal-cbt`)을 그대로 쓴다. 테이블 접두어로 분리된다.
- `codexProxyUrl`: 공용 Codex 프록시 그대로

그다음:
```bash
node scripts/configure.mjs        # worker/wrangler.toml, worker/schema.sql 생성
cd web && npm ci && npx tsc -b && npm run build
cd ../worker && npm ci && npx tsc --noEmit
```

## 5. 로컬 확인 (Browser pane)
```bash
cd worker && printf 'SYNC_KEY=local-dev-key\nCODEX_PROXY_URL=http://127.0.0.1:8086/ask\nCODEX_PROXY_SECRET=local\n' > .dev.vars
npx wrangler d1 execute <d1.name> --local --file=schema.sql && npx wrangler dev   # 백그라운드
```
- 채점은 `scripts/stub-proxy.mjs` 를 백그라운드로 띄우면(:8086) 고정 점수로 흐름만 확인할 수 있다.
- `.claude/launch.json` 의 web 설정으로 preview_start → 비밀번호 `local-dev-key` → 홈, 강의(표·코드), 노트, `/q/<서술형 id>` 채점, 모의고사 제출까지 확인. 콘솔 에러 없는지.

## 6. 배포 (wrangler 는 사용자 계정으로 로그인돼 있음)
```bash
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
  `cd worker && npx wrangler secret put CODEX_PROXY_SECRET < /Users/leo/Documents/development/oracle/.codex-proxy-secret`
  넣기 전까지 서술형은 "채점 실패 → 다시 채점/스스로 채점"으로 동작한다.
- **커스텀 도메인**: `T=$(npx wrangler auth token | tail -1)` 로 Pages 도메인 API 에 등록
  (`POST /accounts/<acc>/pages/projects/<pagesProject>/domains {"name": "<domain>"}`).
  wrangler 토큰엔 DNS 권한이 없으므로 **CNAME `<sub>` → `<pagesProject>.pages.dev` (proxied)** 은 사용자에게 대시보드에서 추가해 달라고 한다.
- 확인: `curl https://<workerName>.<workersSubdomain>.workers.dev/api/health`, 비밀번호로 `/api/progress?rev=0` 200, `https://<pagesProject>.pages.dev` 제목.

## 7. 마무리
- 사용자에게: 접속 주소, 비밀번호 위치(`.sync-key`), 직접 해야 할 것(CNAME, CODEX_PROXY_SECRET)만 짧게.
- 콘텐츠가 담긴 사이트 저장소는 사용자가 원할 때만 GitHub 에 올린다(자료가 저작물일 수 있음). 이 템플릿 저장소에는 **샘플 강의만** 둔다.
