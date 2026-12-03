# 설계 문서 — 학습 사이트 템플릿

이 템플릿으로 만든 사이트(예: `ssp.simplyimg.com`)의 구조. 아래에서 `<id>` 는 `site.config.json` 의 `id`, `<domain>`·`<pagesProject>`·`<contentBucket>` 도 그 설정 값이다.

## 1. 목표와 제약
- **목표**: 한 과목의 기말을 혼자 준비할 때, 강의 이해 → 문제 풀이 → 약점 반복 → 실전 감각까지 한 곳에서. 시험 형식(예: 객관식 위주 + 주관식 몇 문제, "모두 고르시오")에 맞춘다.
- **혼자 쓰는 앱**: 사용자 한 명, 기기 여러 대. 계정 없이 입장 비밀번호 하나.
- **운영비 0에 가깝게**: Cloudflare 무료 범위(Pages·Workers·D1·R2) + 이미 있는 서버(Codex 프록시, Docker 실행기).
- **콘텐츠 비공개**: 강의 원고·문제는 강의 자료를 바탕으로 쓴 것이라 공개 저장소에 두지 않는다. 소스 코드만 공개. 이 템플릿 저장소에는 샘플 콘텐츠(`content.example/`)만 있다.

## 2. 아키텍처
```
브라우저 (React SPA, Cloudflare Pages: <pagesProject>)
  │  ① 입장: 비밀번호 → localStorage
  │  ② GET /api/content ──────────────▶ Worker ──▶ R2 <contentBucket>/<id>/content.js
  │  ③ 진도 동기화 GET/PUT /api/progress ─▶ Worker ──▶ D1 <id>_progress (한 행 JSON)
  │  ④ 꼬리 질문 /api/ask, 서술형 /api/grade, 실습 드릴 /api/drill
  │                                     └─▶ Worker ──▶ Codex 프록시 (Cloudflare Tunnel) ──▶ codex exec
  │  ⑤ 코드 실행 /api/run ─────────────▶ Worker ──▶ 실행기 (Cloudflare Tunnel) ──▶ docker run (일회용)
```
- Worker 라우트는 `<domain>/api/*`, 정적 파일은 Pages. 같은 도메인이라 CORS 걱정이 적다(허용 출처는 `ALLOWED_ORIGINS`).
- D1 은 다른 학습 앱과 공용(`comhwal-cbt`), 테이블은 `<id>_` 접두어로 분리.
- 모든 `/api/*`(health 제외)는 `Authorization: Bearer <SYNC_KEY>` 를 SHA-256 다이제스트 비교(시간 일정)로 확인한다.

## 3. 콘텐츠 파이프라인 (git 밖, R2)
- 원본: `content/` (git 제외) — 강의 `units/NN-id.ts`(슬라이드·노트·문제), `extraMc.ts`, `labs.ts`, `follow.ts`, `gens.ts`(계산 생성기 함수 포함), `meta.ts`(시험 안내 `examNote` 등). 처음엔 `cp -r content.example content`.
- 콘텐츠 파일은 틀만 import 한다: 형식 `web/src/data/types.ts`·`labTypes.ts`, 따라하기 도우미 `followTypes.ts`(`H`, `SH`, `ro`), 생성기 틀 `drill/genkit.ts`(`rng`, `build`, `hex` …), 원고 도우미 `data/md.ts`(`L`). 앱 쪽 `data/labs.ts`·`data/follow.ts`·`drill/gens.ts` 는 `content()` 에서 목록을 꺼내는 얇은 층이다.
- `scripts/content.mjs`: 엔트리 파일을 만들고 → `tsc --noEmit`(web 의 타입으로 검사) → rolldown 으로 **ESM 한 파일**(minify) → `wrangler r2 object put`. 운영 업로드 때는 원본 TS 를 tar.gz 로 함께 올려 백업(`--pull-src` 로 복원).
- 생성기처럼 **함수가 있는 콘텐츠**도 담기 위해 JSON 이 아니라 JS 모듈로 묶었다.
- 브라우저(`web/src/content.ts`): `/api/content` 를 받아 Blob URL 로 `import()` → `setContent()`. 응답은 Cache Storage 에 두어 오프라인이면 마지막 사본을 쓴다. Worker 는 R2 ETag 로 304 를 돌려준다.
- **부팅 순서**(`main.tsx`): 입장 확인 → 콘텐츠 로드 → 그다음에 `import("./App")`. `bank.ts`·`lessons.ts` 처럼 모듈을 불러올 때 문제 목록을 계산하는 코드가 채워진 콘텐츠를 보게 하려는 것.
- 콘텐츠만 바꾸면 앱 재배포 없이 R2 업로드만 하면 된다.

## 4. 데이터 모델
### 콘텐츠 형식 (`web/src/data/types.ts` 외)
- `UnitData = { unit: { id, no, part, title, hook, slides[] }, notes, questions[] }`
- 객관식 `{ t: "mc", q, x?, o: [문자, "+"|"-", 보기, 해설][], p, n? }` — 정답 수 = `+` 수, 문제에 "**모두**"가 있으면 개수를 알려 주지 않는 모두 고르기.
- 서술형 `{ t: "w", q, a(모범답안), r(채점 기준)[], short? }`
- 실습 `Lab = { id, unit, statement, lang, files, tests[{stdin,args,check,exit,files}], hints, solution }`
- 따라하기 `Follow = { id, unit, head(미리 채움), steps[{say, code, blanks}], tests, lab? }`
- 계산 생성기 `GenTopic = { id, name, unit, freq, gen(rng) → { q, x?, opts[{text, ok, why}], p } }`

### 진도 상태 (`web/src/merge.ts`, 브라우저·Worker 공용)
`State` 는 맵들의 모음이고 **기록(맵의 항목) 하나가 병합 단위**다.

| 맵 | 키 | 값 |
| --- | --- | --- |
| `lessons` | 강의 id | 슬라이드 위치·완료·OX 체크 |
| `stages` | `unit-index` | 최고 점수·별 |
| `answers` | 문제 id | 마지막 답·정오·시도·연속 정답 |
| `wrong` | 문제 id | 오답 노트(연속 정답 수, 2 → 졸업) |
| `days` | YYYY-MM-DD | 그날 XP (`xp` 는 합계) |
| `labs` | 실습 id | 통과·최고·시도·마지막 코드 |
| `drill` | 주제 id | N제 숙련도(n, ok, EWMA m) |
| `drillq` | 문제 key | N제 오답 복습 카드(단계·due=푼 문제 수) |
| `follow` | 따라하기 id | 통과 단계·정확도·타수 |
| `lq` / `lh` / `lm` | id / id / 개념 | 실습 드릴 재생목록 / 채점 기록 / 개념 숙련도 |

## 5. 동기화와 병합
- 기록마다 마지막 변경 시각(`stamps[path]`)을 두고 **늦게 바뀐 쪽이 이긴다**. 지운 기록은 값 없이 시각만 남겨, 지운 것도 최신이면 이긴다(오답 노트 졸업 등).
- "처음부터 다시"는 `resetAt` 을 올려 그 이전 기록을 모든 기기에서 버린다.
- 브라우저는 바뀐 게 있을 때만 조용히 PUT(디바운스), 화면 복귀·주기적으로 GET(`rev` 로 304). Worker 는 받은 상태와 D1 상태를 같은 `merge()` 로 합쳐 저장한다.

## 6. 객관식 N제
### 출제 (`drill/engine.ts`)
- 주제 = 계산 생성기 id(`g-*`) + 강의별 개념 객관식(`u:<강의 id>`).
- 숙련도 `m` = 지수 이동 평균(초기 0.5, `m ← 0.65m + 0.35·정답`). 2문제 이상 풀고 `m < 0.7` 이면 약점.
- 다음 문제:
  1. 복습 시점이 된 카드(오래 기다린 순) 중 **직전 2문제와 다른 주제**.
  2. 없으면 새 문제: 직전 2문제 주제를 빼고, 가중치 `freq × (1 + 1.5(1 − m)) × 0.3^(최근 6문제 중 그 주제 수)` 로 뽑는다 → 약점·빈출을 더 내되 **같은 유형이 몰리지 않게**(interleaving).
  3. 개념 문제는 이번 회차에 안 낸 것, 아직 못 맞힌 것을 70% 확률로 우선.
- 계산 문제는 `gen:<주제>:<seed>` 로 저장해 같은 seed 면 같은 문제를 다시 만든다. 오답 보기는 흔한 실수(끝 padding 누락, 바이트/원소 혼동, 10진/16진 혼동 …)로 만든다. 생성기는 seed 수천 개로 퍼징(보기 4개·서로 다름·정답 1개).

### 오답 복습 간격 (`drill/srs.ts`)
- 시간(날짜)이 아니라 **그 뒤로 푼 문제 수**로 잰다. 시험 전 며칠 동안 몰아서 푸는 사용 패턴에서는 날짜 간격보다 문제 수 간격이 맞고, 체감 난이도를 따로 고르지 않아도 된다.
- 카드 `{ stage, due(누적 푼 문제 수), reps, lapses }`.
- 틀림(모르겠음 포함) → 단계 0. 복습 카드를 맞힘 → 다음 단계, 마지막 단계(3)에서 맞히면 졸업(목록에서 빠짐). 복습 중에 틀리면 단계 0 부터.
- 간격은 **로그정규 분포**: `ln(간격) ~ N(ln(4·3^단계), 0.35²)`, 최소 2문제(바로 다음엔 안 나옴). 중앙값 4 → 12 → 36 → 108문제, 대략 p10~p90 이 중앙값의 0.6~1.6배라 여러 카드가 한꺼번에 몰리지 않는다.
- 섞기: 복습이 2문제 연달아 나왔으면 새 문제 하나를 끼운다(복습 모드 제외). 복습 모드는 아직 때가 안 된 카드도 가까운 순으로 낸다.
- 복습으로 다시 낼 때는 외운 위치로 맞히지 않게 **보기 순서를 섞고**(화면의 A·B·C·D 는 위에서부터 다시 매김, 정답 판정은 보기의 원래 문자로), **계산 문제는 같은 주제로 숫자를 새로 뽑는다**(카드 key 는 그대로라 복습 단계가 이어짐). "틀린 문제 바로 다시"도 같다.
- 계산 문제를 틀리면 숫자만 바꾼 **유사 문제** 카드도 함께(한 번 맞히면 빠짐).
- 예전 시간 기준 카드는 처음 열 때 한 번 바꿔 저장하고, 다음 20문제에 흩어 놓는다.

## 7. 실습 · 따라하기 · 실습 드릴
### 실행기 (`runner/`)
- Worker `/api/run` → 실행기 `POST /run { files, cases[{stdin, args}], timeout }` → `{ compile, cases[{stdout, stderr, exit, signal, ms, timeout, files}] }`.
- 실행마다 **새 컨테이너**: `--network none --memory 256m --memory-swap 256m --pids-limit 64 --cpus 1 --read-only --tmpfs /tmp:exec,size=32m --cap-drop ALL --security-opt no-new-privileges --ulimit fsize=4MB`, uid 10001. `gcc -std=gnu11 -O2 -Wall -pthread` 또는 `bash`. 시간 제한(기본 3초) 넘기면 kill. 동시 2개, 대기 8개, 넘치면 429.
- 실행기는 `127.0.0.1` 에만 열고 Cloudflare Tunnel 로 노출, `Bearer RUNNER_SECRET` 필요.
- 채점(`labGrade.ts`): stdout 비교(exact / 줄 순서 무관 sorted / contains / regex), 종료 코드, 만들어져야 할 파일. 실패 이유를 한국어로(시간 초과면 "pipe 끝을 안 닫았는지").

### 따라하기 (`pages/Follow.tsx`)
- 헤더(`head`)는 미리 채우고, 단계 코드만 한 글자씩. 틀린 글자는 들어가지 않고 오타 수만 센다. Enter 뒤 들여쓰기 자동, Tab 은 공백 건너뛰기.
- 1단계 전체 보임 → 2단계 `blanks` 토큰 가림 → 3단계 설명만. 가려진 곳에서 두 번 틀리면 다음 단어를 보여 준다.
- 입력은 `useReducer` 로 처리(빠른 연속 입력에도 상태가 어긋나지 않게). 한글 자판이어도 `KeyboardEvent.code` 로 영문을 얻는다.
- 다 치면 실제로 컴파일·실행해 기대 출력과 비교.

### 실습 드릴 (`drill/labdrill.ts`, `pages/LabDrill.tsx`)
- 재생목록(`lq`, `ord` 순) 맨 앞을 풀고 제출하면 **바로 다음 문제**로 넘어가고, 채점은 모듈 수준 작업으로 백그라운드에서: 실행(실습은 테스트 + 실습 기록 반영) → 실행 요약을 `/api/drill` 로 → Codex 가 JSON `{score, pass, feedback, fix, weak[], next[]}`.
- `weak` 는 `concepts.ts` 의 키 중에서만. 그 개념의 따라하기를 아직 안 했으면 먼저 넣고, Codex 가 만든 다음 문제(작은 C/셸 과제, 시작 코드·기대 출력 포함)를 **지금 문제 바로 뒤**에 넣는다.
- 재생목록은 드래그·위/아래·지금 풀기·빼기·문제 은행에서 추가. 채점이 끝나면 토스트, 끊긴 채점은 "다시 채점".

## 8. Codex 연동
- 공용 Codex 프록시(다른 서버, Cloudflare Tunnel, `Bearer CODEX_PROXY_SECRET`)가 `codex exec` 를 돌린다. 모델은 사용자가 고른다(꼬리 질문 창의 모델 선택).
- 꼬리 질문: 앱 전체 큐에서 하나씩, 대기 중 취소는 큐에서 빼고 생각 중 취소는 요청을 끊는다(`enable_request_signal`). 질문·답은 D1 `<id>_qa`.
- 서술형 채점: 모범답안·채점 기준으로 10점 만점 JSON. 같은 답안은 브라우저 캐시, 동시 2개, 429 면 재시도.
- 모든 프롬프트는 "파일을 만들거나 명령을 실행하지 않는다", "JSON 하나만"을 명시하고, Worker 가 길이 제한·키 화이트리스트로 응답을 검증한다.

## 9. 보안
| 위협 | 대응 |
| --- | --- |
| 콘텐츠 유출 | git 제외(`content/`, `ref/`), R2 에 두고 `/api/content` 는 입장 비밀번호 필요. 앱 번들에는 콘텐츠가 없다 |
| 비밀값 유출 | `SYNC_KEY`·`CODEX_PROXY_SECRET`·`RUNNER_SECRET` 은 Worker secret, 로컬 값은 git 제외 파일(`.sync-key`, `.runner-secret`, `worker/.dev.vars`) |
| 무단 API 사용 | 모든 `/api/*` Bearer 확인(시간 일정 비교), CORS 허용 출처 제한 |
| 실습 코드 악용 | 일회용 컨테이너, 네트워크 없음, 자원·시간 제한, 권한 제거, 실행기는 Tunnel 뒤 + 비밀값 |
| Codex 프롬프트 주입 | 사용자 코드·답안은 데이터로만 전달, 출력은 스키마 검증 후 사용, 프록시는 명령 실행 금지 지시 |
| 비용 폭주 | 실행기·프록시 동시성 제한과 429, 요청 크기 제한(실행 256KB, 답안·코드 길이 상한) |

## 10. 배포
- 콘텐츠: `node scripts/content.mjs --remote` (R2).
- Worker: `node scripts/configure.mjs` → `wrangler deploy` (D1 스키마는 `schema.sql`).
- Pages: `npm run build` → `wrangler pages deploy`. `main` push 시 GitHub Actions 가 바뀐 부분만 배포.
- 새 과목 사이트는 이 템플릿(`DWL21/study-site-template`)에서 시작한다. 사이트 저장소를 공개해도 `content/` 는 git 에 없으므로 강의·문제는 노출되지 않는다.
