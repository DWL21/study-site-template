import { Hono } from "hono";
import { cors } from "hono/cors";
import { blank, merge, normalize } from "../../web/src/merge";
import { CONCEPTS, CONCEPT_IDS, type DrillGrade, type GenTask } from "../../web/src/drill/concepts";
import site from "../../site.config.json";

/** D1 테이블 이름 (site.config.json 의 id 접두어, schema.sql 은 scripts/configure.mjs 가 만든다) */
const T = { progress: `${site.id}_progress`, qa: `${site.id}_qa`, grades: `${site.id}_grades` };

type Env = {
  DB: D1Database;
  ALLOWED_ORIGINS: string;
  SYNC_KEY: string; // secret: 입장 비밀번호
  CONTENT: R2Bucket; // 강의·문제 콘텐츠 (git 에 없음)
  CODEX_PROXY_URL: string; // Codex 프록시 (Cloudflare Tunnel)
  CODEX_PROXY_SECRET: string; // secret: 프록시와 공유하는 비밀
  RUNNER_URL: string; // 실습 코드 실행기 (runner/)
  RUNNER_SECRET: string; // secret: 실행기와 공유하는 비밀
};

const app = new Hono<{ Bindings: Env }>();
const ROW = "me";

app.use("/api/*", async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim());
  return cors({
    origin: (o) => (allowed.includes(o) || o.startsWith("http://localhost") || (o.endsWith(`.${site.pagesProject}.pages.dev`) || o === `https://${site.pagesProject}.pages.dev`) ? o : allowed[0]),
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "PUT", "POST", "DELETE", "OPTIONS"],
    maxAge: 86400,
  })(c, next);
});

/** 길이가 달라도 시간이 일정하게 비교 */
async function sameKey(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}

app.use("/api/*", async (c, next) => {
  if (c.req.method === "OPTIONS" || c.req.path === "/api/health") return next();
  const auth = c.req.header("Authorization") || "";
  const key = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!c.env.SYNC_KEY || !key || !(await sameKey(key, c.env.SYNC_KEY))) return c.json({ error: "unauthorized" }, 401);
  await next();
});

app.get("/api/health", (c) => c.json({ ok: true }));

/* ---------- 강의·문제 콘텐츠 (R2, 입장 비밀번호가 있어야 받음) ---------- */
app.get("/api/content", async (c) => {
  if (!c.env.CONTENT) return c.json({ error: "content bucket not bound" }, 503);
  const obj = await c.env.CONTENT.get(`${site.id}/content.js`, { onlyIf: c.req.raw.headers });
  if (!obj) return c.json({ error: "content not uploaded" }, 404);
  const headers = new Headers({ "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "private, no-cache", ETag: obj.httpEtag });
  if (!("body" in obj)) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { headers });
});

/* ---------- 진도 ---------- */
async function loadRow(db: D1Database) {
  const row = await db.prepare(`SELECT state, updated_at FROM ${T.progress} WHERE id = ?`).bind(ROW).first<{ state: string; updated_at: number }>();
  return row ? { state: normalize(JSON.parse(row.state)), raw: row.state, rev: row.updated_at } : { state: blank(), raw: "", rev: 0 };
}

// ?rev= 가 서버 버전과 같으면 304 (본문 없이 끝나 요청이 가볍다)
app.get("/api/progress", async (c) => {
  const row = await loadRow(c.env.DB);
  if (row.rev && c.req.query("rev") === String(row.rev)) return c.body(null, 304);
  return c.json({ state: row.state, rev: row.rev });
});

// 받은 진도를 저장된 진도와 합친다(기록마다 최신 변경이 이김). 바뀐 게 없으면 쓰지 않는다.
app.put("/api/progress", async (c) => {
  const body = await c.req.json<{ state?: unknown }>().catch(() => ({ state: undefined }));
  if (!body.state) return c.json({ error: "state required" }, 400);
  if (JSON.stringify(body.state).length > 2_000_000) return c.json({ error: "too large" }, 413);
  const row = await loadRow(c.env.DB);
  const merged = merge(row.state, body.state);
  const json = JSON.stringify(merged);
  if (json === row.raw) return c.json({ state: merged, rev: row.rev });
  const rev = Math.max(Date.now(), row.rev + 1);
  await c.env.DB.prepare(
    `INSERT INTO ${T.progress} (id, state, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET state = ?2, updated_at = ?3`,
  ).bind(ROW, json, rev).run();
  return c.json({ state: merged, rev });
});

/* ---------- 꼬리 질문 (Codex) ---------- */
type QA = { id: number; ref: string; title: string; question: string; answer: string; ms: number; created_at: number };

function buildPrompt(context: string, history: QA[], question: string) {
  const past = history.map((h) => `Q: ${h.question}\nA: ${h.answer}`).join("\n\n");
  return [
    `너는 ${site.subject}를 가르치는 명강사다. 학생이 공부하던 문제나 강의에 대해 꼬리 질문을 했다.`,
    "규칙:",
    `- 한국어로 답한다. ${site.termsHint}`,
    "- 결론부터 1~2문장, 이어서 이유(커널·메모리 안에서 무슨 일이 일어나는지)를 짧게. 필요하면 짧은 C 코드나 표를 쓴다(마크다운: **굵게**, `코드`, ``` 블록, - 목록, | 표).",
    "- 시험 함정이 답에 직접 관련될 때만 한 줄로 덧붙인다.",
    "- 일반 질문은 2~4문장(대략 150~300자). 자세한 설명을 요청하거나 코드가 필요하면 필요한 만큼만 늘린다. 확실하지 않으면 그 점을 밝힌다.",
    "- 파일을 만들거나 명령을 실행하지 말고, 답변 본문만 출력한다.",
    "",
    "[학생이 보고 있던 내용]",
    context,
    ...(past ? ["", "[앞서 나눈 질문과 답변]", past] : []),
    "",
    "[이번 질문]",
    question,
  ].join("\n");
}

/* ---------- 서술형 채점 (Codex) ---------- */
type Grade = { score: number; feedback: string; missing: string[] };

function gradePrompt(q: { question: string; code?: string; model: string; rubric: string[]; answer: string }) {
  return [
    `너는 ${site.subject} 서술형 채점관이다. 학생 답안을 모범답안과 채점 기준으로 채점한다.`,
    "채점 규칙:",
    "- 10점 만점 정수. 채점 기준 항목이 모두 정확히 들어 있으면 10점. 빠지거나 틀린 항목만큼 깎는다.",
    "- 표현이 달라도 뜻이 맞으면 인정한다. 모범답안보다 짧아도 핵심이 맞으면 높은 점수.",
    "- 사실이 틀린 내용은 그 항목을 0점 처리한다.",
    "- 답이 비었거나 무관하면 0점.",
    "- feedback은 한국어 1~2문장: 점수의 핵심 이유와 가장 중요한 보완점을 구체적으로. 같은 설명을 반복하지 않는다.",
    "- missing은 빠지거나 틀린 채점 기준 항목을 짧은 구절로 나열한 배열. 없으면 [].",
    "- 오직 JSON 한 개만 출력한다. 다른 글·코드 블록 표시 없이: {\"score\": 7, \"feedback\": \"...\", \"missing\": [\"...\"]}",
    "- 파일을 만들거나 명령을 실행하지 않는다.",
    "",
    "[문제]",
    q.question,
    ...(q.code ? ["", "[제시 코드]", q.code] : []),
    "",
    "[모범답안]",
    q.model,
    "",
    "[채점 기준]",
    ...q.rubric.map((r, i) => `${i + 1}. ${r}`),
    "",
    "[학생 답안]",
    q.answer,
  ].join("\n");
}

function parseGrade(text: string): Grade | null {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(text.slice(a, b + 1)) as Partial<Grade>;
    const score = Math.max(0, Math.min(10, Math.round(Number(j.score))));
    if (!Number.isFinite(score)) return null;
    return { score, feedback: String(j.feedback || "").slice(0, 2000), missing: Array.isArray(j.missing) ? j.missing.map(String).slice(0, 8) : [] };
  } catch { return null; }
}

app.post("/api/grade", async (c) => {
  const b = await c.req.json<{ qid?: string; question?: string; code?: string; model?: string; rubric?: string[]; answer?: string; codexModel?: unknown }>().catch(() => ({}) as Record<string, never>);
  const qid = (b.qid || "").slice(0, 40), answer = (b.answer || "").trim().slice(0, 6_000);
  if (!qid || !b.question || !b.model) return c.json({ error: "qid, question, model required" }, 400);
  if (!answer) return c.json({ grade: { score: 0, feedback: "답안이 비어 있어요.", missing: b.rubric || [] } satisfies Grade });
  if (!c.env.CODEX_PROXY_URL || !c.env.CODEX_PROXY_SECRET) return c.json({ error: "codex proxy not configured" }, 503);
  const prompt = gradePrompt({
    question: b.question.slice(0, 4_000), code: b.code?.slice(0, 4_000), model: b.model.slice(0, 6_000),
    rubric: (b.rubric || []).slice(0, 10).map((r) => String(r).slice(0, 300)), answer,
  });
  const started = Date.now();
  let text = "";
  try {
    const res = await fetch(c.env.CODEX_PROXY_URL, {
      method: "POST",
      signal: c.req.raw.signal,
      headers: { Authorization: `Bearer ${c.env.CODEX_PROXY_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, effort: "low", model: b.codexModel }),
    });
    if (res.status === 429) return c.json({ error: "busy" }, 429);
    if (!res.ok) return c.json({ error: `proxy ${res.status}` }, 502);
    text = ((await res.json()) as { answer?: string }).answer || "";
  } catch {
    return c.json({ error: "proxy unreachable" }, 502);
  }
  const grade = parseGrade(text);
  if (!grade) return c.json({ error: "bad grader output" }, 502);
  await c.env.DB.prepare(`INSERT INTO ${T.grades} (qid, answer, score, feedback, ms, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(qid, answer, grade.score, grade.feedback, Date.now() - started, Date.now()).run().catch(() => {});
  return c.json({ grade });
});

/* ---------- 실습 드릴: 제출마다 Codex 채점 + 모르는 부분 진단 + 다음 문제 생성 ---------- */
type DrillReq = {
  task?: { title?: string; statement?: string; concept?: string; lang?: string };
  code?: string;
  run?: string; // 실행 결과 요약 (컴파일 오류, 케이스별 출력·기대·통과)
  weak?: string[]; // 지금까지 약한 개념
  recent?: string[]; // 최근 문제 제목 (겹치지 않게)
  codexModel?: unknown;
};

function drillPrompt(b: Required<Pick<DrillReq, "code" | "run">> & DrillReq) {
  const lang = b.task?.lang === "sh" ? "sh" : "c";
  return [
    `너는 ${site.subject} 실습 조교다. 학생이 낸 ${lang === "sh" ? "bash 스크립트" : "C 코드"}를 채점하고, 모르는 개념을 진단하고, 그 약점을 메울 다음 연습 문제를 만든다.`,
    "",
    "채점 규칙:",
    "- score: 10점 만점 정수. 실행 결과(테스트 통과 여부)를 가장 크게 보고, 시스템 콜 사용의 정확성(반환값 처리, 안 쓰는 fd 닫기, wait, NULL 끝 등)을 본다.",
    "- pass: 문제 요구를 제대로 만족하면 true.",
    "- feedback: 한국어 2문장 이내. 잘한 점 한 가지와 가장 중요한 문제점.",
    "- fix: 가장 중요한 교정 한 줄(코드 조각 가능).",
    `- weak: 학생이 모르거나 헷갈린 개념 키 배열(0~2개). 다음 중에서만 고른다: ${CONCEPT_IDS.map((k) => `${k}(${CONCEPTS[k]})`).join(", ")}`,
    "",
    "다음 문제(next) 규칙:",
    "- weak 가 있으면 그 개념만 집중 연습하는 작은 문제 1~2개. pass 이고 weak 가 없으면 같은 개념에서 한 단계 어려운 문제 1개, 또는 [].",
    "- 10~30줄 안에 풀리는 크기. 실행 환경: Linux, 네트워크 없음, gcc -std=gnu11 -O2 -Wall -pthread 또는 bash. 출력은 항상 같아야 한다(순서가 갈리는 출력 금지).",
    "- statement: 한국어 마크다운, 무엇을 입력받아 무엇을 출력하는지 정확히. starter: 헤더와 main 뼈대 + /* TODO */ (정답 코드를 넣지 않는다).",
    "- C 코드 스타일: if/for/while 은 항상 중괄호, 여는 중괄호는 같은 줄 끝, 본문은 다음 줄(예: `if (x) {` 줄바꿈 본문 줄바꿈 `}`).",
    "- expect: 주어진 stdin/args 로 정답 코드를 돌렸을 때의 표준 출력 전체(정확히 알 수 없으면 \"\").",
    `- 최근 문제와 겹치지 않게: ${(b.recent || []).slice(0, 10).join(" / ") || "없음"}`,
    "",
    "오직 JSON 한 개만 출력한다(코드 블록 표시 없이). 파일을 만들거나 명령을 실행하지 않는다.",
    '{"score":7,"pass":false,"feedback":"...","fix":"...","weak":["pipe"],"next":[{"title":"...","concept":"pipe","statement":"...","lang":"c","starter":"...","stdin":"","args":[],"expect":"..."}]}',
    "",
    `[지금까지 약한 개념] ${(b.weak || []).join(", ") || "없음"}`,
    "",
    "[문제]",
    `${b.task?.title || ""}`,
    (b.task?.statement || "").slice(0, 4_000),
    "",
    "[학생 코드]",
    b.code,
    "",
    "[실행 결과]",
    b.run,
  ].join("\n");
}

function parseDrill(text: string): DrillGrade | null {
  const a = text.indexOf("{"), z = text.lastIndexOf("}");
  if (a < 0 || z <= a) return null;
  try {
    const j = JSON.parse(text.slice(a, z + 1)) as Partial<DrillGrade>;
    const score = Math.max(0, Math.min(10, Math.round(Number(j.score))));
    if (!Number.isFinite(score)) return null;
    const next: GenTask[] = (Array.isArray(j.next) ? j.next : []).slice(0, 2).flatMap((t) => {
      if (!t || typeof t !== "object" || !t.title || !t.statement) return [];
      const lang = t.lang === "sh" ? "sh" : "c";
      return [{
        title: String(t.title).slice(0, 80), concept: CONCEPT_IDS.includes(String(t.concept)) ? String(t.concept) : "", statement: String(t.statement).slice(0, 3_000),
        lang, starter: String(t.starter || "").slice(0, 4_000), stdin: String(t.stdin || "").slice(0, 2_000),
        args: Array.isArray(t.args) ? t.args.map(String).slice(0, 8) : [], expect: String(t.expect || "").slice(0, 4_000),
      } satisfies GenTask];
    });
    return {
      score, pass: Boolean(j.pass), feedback: String(j.feedback || "").slice(0, 1_000), fix: String(j.fix || "").slice(0, 500),
      weak: (Array.isArray(j.weak) ? j.weak : []).map(String).filter((k) => CONCEPT_IDS.includes(k)).slice(0, 2), next,
    };
  } catch { return null; }
}

app.post("/api/drill", async (c) => {
  const b = await c.req.json<DrillReq>().catch(() => ({}) as DrillReq);
  const code = (b.code || "").slice(0, 12_000), run = (b.run || "").slice(0, 6_000);
  if (!b.task?.statement) return c.json({ error: "task required" }, 400);
  if (!code.trim()) return c.json({ grade: { score: 0, pass: false, feedback: "코드가 비어 있어요.", fix: "", weak: [], next: [] } satisfies DrillGrade });
  if (!c.env.CODEX_PROXY_URL || !c.env.CODEX_PROXY_SECRET) return c.json({ error: "codex proxy not configured" }, 503);
  let text = "";
  try {
    const res = await fetch(c.env.CODEX_PROXY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${c.env.CODEX_PROXY_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: drillPrompt({ ...b, code, run }), effort: "low", model: b.codexModel }),
    });
    if (res.status === 429) return c.json({ error: "busy" }, 429);
    if (!res.ok) return c.json({ error: `proxy ${res.status}` }, 502);
    text = ((await res.json()) as { answer?: string }).answer || "";
  } catch {
    return c.json({ error: "proxy unreachable" }, 502);
  }
  const grade = parseDrill(text);
  if (!grade) return c.json({ error: "bad grader output" }, 502);
  return c.json({ grade });
});

/* ---------- 실습 코드 실행 (서버의 docker) ---------- */
app.post("/api/run", async (c) => {
  if (!c.env.RUNNER_URL || !c.env.RUNNER_SECRET) return c.json({ error: "runner not configured" }, 503);
  const body = await c.req.text();
  if (body.length > 256 * 1024) return c.json({ error: "too large" }, 413);
  try {
    const res = await fetch(c.env.RUNNER_URL, {
      method: "POST",
      signal: c.req.raw.signal,
      headers: { Authorization: `Bearer ${c.env.RUNNER_SECRET}`, "Content-Type": "application/json" },
      body,
    });
    return new Response(res.body, { status: res.status, headers: { "Content-Type": "application/json" } });
  } catch {
    return c.json({ error: "runner unreachable" }, 502);
  }
});

app.post("/api/ask", async (c) => {
  const b = await c.req.json<{ ref?: string; title?: string; context?: string; question?: string; codexModel?: unknown }>().catch(() => ({}) as Record<string, string>);
  const ref = (b.ref || "").slice(0, 80), title = (b.title || "").slice(0, 200);
  const context = (b.context || "").slice(0, 12_000), question = (b.question || "").trim().slice(0, 2_000);
  if (!ref || !question) return c.json({ error: "ref, question required" }, 400);
  if (!c.env.CODEX_PROXY_URL || !c.env.CODEX_PROXY_SECRET) return c.json({ error: "codex proxy not configured" }, 503);

  const { results: history } = await c.env.DB
    .prepare(`SELECT * FROM (SELECT * FROM ${T.qa} WHERE ref = ? ORDER BY created_at DESC LIMIT 4) ORDER BY created_at`)
    .bind(ref).all<QA>();

  const started = Date.now();
  const signal = c.req.raw.signal; // 브라우저가 취소하면 프록시 요청도 끊는다(프록시가 codex 를 멈춤)
  let answer = "";
  try {
    const res = await fetch(c.env.CODEX_PROXY_URL, {
      method: "POST",
      signal,
      headers: { Authorization: `Bearer ${c.env.CODEX_PROXY_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: buildPrompt(context, history, question), effort: "low", model: b.codexModel }),
    });
    if (res.status === 429) return c.json({ error: "busy" }, 429);
    if (!res.ok) return c.json({ error: `proxy ${res.status}` }, 502);
    answer = ((await res.json()) as { answer?: string }).answer?.trim() || "";
  } catch {
    return c.json({ error: "proxy unreachable" }, 502);
  }
  if (!answer) return c.json({ error: "empty answer" }, 502);
  if (signal.aborted) return c.json({ error: "cancelled" }, 409); // 취소된 질문은 기록하지 않는다

  const ms = Date.now() - started, now = Date.now();
  const r = await c.env.DB.prepare(`INSERT INTO ${T.qa} (ref, title, question, answer, ms, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(ref, title, question, answer, ms, now).run();
  return c.json({ item: { id: r.meta.last_row_id, ref, title, question, answer, ms, created_at: now } satisfies QA });
});

// 사용량: Codex(ChatGPT 계정)의 5시간·주간 한도 + D1 에 쌓인 꼬리 질문 수. 프록시가 안 되면 codex 는 null.
app.get("/api/usage", async (c) => {
  const kstMidnight = (() => { const d = new Date(Date.now() + 9 * 3600_000); d.setUTCHours(0, 0, 0, 0); return d.getTime() - 9 * 3600_000; })();
  const statsP = c.env.DB.prepare(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS today,
            COALESCE(SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END), 0) AS week,
            CAST(COALESCE(AVG(ms), 0) AS INTEGER) AS avgMs
       FROM ${T.qa}`,
  ).bind(kstMidnight, Date.now() - 7 * 86400_000).first<{ total: number; today: number; week: number; avgMs: number }>();

  const codexP = (async () => {
    if (!c.env.CODEX_PROXY_URL || !c.env.CODEX_PROXY_SECRET) return null;
    try {
      const r = await fetch(c.env.CODEX_PROXY_URL.replace(/\/ask$/, "/usage"), {
        headers: { Authorization: `Bearer ${c.env.CODEX_PROXY_SECRET}` },
        signal: AbortSignal.timeout(12_000),
      });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  })();

  const [qa, codex] = await Promise.all([statsP, codexP]);
  return c.json({ codex, qa });
});

// ?ref= 가 있으면 그 문제/슬라이드의 기록, 없으면 최근 기록 전체
app.get("/api/qa", async (c) => {
  const ref = c.req.query("ref");
  const stmt = ref
    ? c.env.DB.prepare(`SELECT * FROM ${T.qa} WHERE ref = ? ORDER BY created_at`).bind(ref)
    : c.env.DB.prepare(`SELECT * FROM ${T.qa} ORDER BY created_at DESC LIMIT 300`);
  const { results } = await stmt.all<QA>();
  return c.json({ items: results });
});

app.delete("/api/qa/:id", async (c) => {
  await c.env.DB.prepare(`DELETE FROM ${T.qa} WHERE id = ?`).bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});

app.notFound((c) => c.json({ error: "not found" }, 404));

export default app;
