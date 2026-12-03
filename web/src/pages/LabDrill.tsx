import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Editor from "@monaco-editor/react";
import {
  ArrowDown, ArrowUp, Bot, CircleCheck, CircleX, GripVertical, Keyboard, ListPlus, Loader2, Play, Plus, RotateCcw, Send, SkipForward, Sparkles, Trash2, TriangleAlert, X,
} from "lucide-react";
import { Md, Inline } from "../md";
import { useProgress } from "../progress";
import type { LHItem } from "../merge";
import type { RunResult } from "../labGrade";
import { CONCEPTS } from "../drill/concepts";
import {
  enqueue, isRunning, LIBRARY, loadDraft, moveTo, onGraded, playNow, queue, regrade, remove, runOnly, sameOut, saveDraft, seed, submitDrill, titleOf, view, weakConcepts,
} from "../drill/labdrill";

const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};

type Toast = { hid: string; h: LHItem };

export default function LabDrill() {
  const s = useProgress();
  const q = queue(s);
  const cur = q[0] ? view(q[0][0], q[0][1]) : null;
  const [code, setCode] = useState("");
  const [out, setOut] = useState<{ loading?: boolean; r?: RunResult; err?: string } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [dark, setDark] = useState(isDark);
  const codeRef = useRef("");

  // 재생목록이 비면 추천으로 채운다
  useEffect(() => { if (!q.length) seed(3, true); }, [q.length]);
  // 지금 문제가 바뀌면 초안 불러오기
  useEffect(() => {
    if (!cur) return;
    const c = loadDraft(cur);
    setCode(c); codeRef.current = c; setOut(null);
  }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 지금 문제가 따라하기이고 큐에 들어온 뒤 완료했으면 자동으로 넘김
  useEffect(() => {
    if (cur?.item.kind === "follow" && cur.item.ref && (s.follow[cur.item.ref]?.at || 0) > cur.item.at) remove(cur.id);
  }, [cur, s.follow]);
  // 백그라운드 채점이 끝나면 알림
  useEffect(() => onGraded((hid, h) => {
    setToasts((t) => [...t, { hid, h }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.hid !== hid)), 9000);
  }), []);
  useEffect(() => {
    const ob = new MutationObserver(() => setDark(isDark()));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => ob.disconnect();
  }, []);

  const history = useMemo(() => Object.entries(s.lh).sort((a, b) => b[1].at - a[1].at), [s.lh]);
  const grading = history.filter(([k, h]) => h.status === "grading" && isRunning(k)).length;
  const weak = weakConcepts(s);

  const onChange = (v?: string) => {
    const c = v ?? "";
    setCode(c); codeRef.current = c;
    if (cur) saveDraft(cur.id, c);
  };
  const run = async () => {
    if (!cur) return;
    setOut({ loading: true });
    try {
      const t = cur.tests[0];
      setOut({ r: await runOnly(cur, codeRef.current, t?.stdin ?? "", t?.args ?? []) });
    } catch (e) { setOut({ err: (e as Error).message }); }
  };
  const submit = () => {
    if (!cur || !codeRef.current.trim()) return;
    submitDrill(cur, codeRef.current);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter") return;
      e.preventDefault();
      if (e.shiftKey) submit(); else void run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const expect = cur?.tests[0]?.check.kind === "exact" ? cur.tests[0].check.out : "";

  return (
    <div className="ld">
      <header className="ld-head">
        <div>
          <p className="eyebrow">실습 드릴</p>
          <h1>풀고 → 제출 → 다음 문제</h1>
          <p className="muted small">제출하면 바로 다음 문제로 넘어가고, 실행과 Codex 채점은 뒤에서 돌아요. 채점에서 모르는 부분이 보이면 그걸 겨냥한 문제가 재생목록에 들어옵니다. 재생목록은 끌어서 순서를 바꾸거나 빼고 더할 수 있어요.</p>
        </div>
        <div className="ld-weak">
          {weak.length ? weak.map((c) => <span key={c} className="pill pill-weak">{CONCEPTS[c]} {Math.round((s.lm[c]?.m ?? 0.5) * 100)}%</span>) : <span className="muted small">약한 개념이 아직 없어요</span>}
          {grading > 0 && <span className="pill ld-grading"><Loader2 size={12} className="spin" /> 채점 중 {grading}</span>}
        </div>
      </header>

      <div className="ld-body">
        <section className="ld-main">
          {!cur && <p className="muted">재생목록을 채우는 중…</p>}
          {cur && (
            <>
              <div className="ld-task">
                <div className="qmeta">
                  <span className={`pill ${cur.item.kind === "gen" ? "pill-variant" : ""}`}>{cur.item.kind === "gen" ? <><Bot size={12} /> AI 문제</> : cur.item.kind === "follow" ? <><Keyboard size={12} /> 따라하기</> : "실습"}</span>
                  {cur.item.concept && <span className="muted small">{CONCEPTS[cur.item.concept]}</span>}
                  {cur.item.why && <span className="muted small">· {cur.item.why}</span>}
                </div>
                <h2>{cur.title}</h2>
                <div className="ld-st"><Md src={cur.statement} /></div>
                {(cur.tests[0]?.args?.length || cur.tests[0]?.stdin) && cur.item.kind !== "follow" ? (
                  <p className="muted small num">예시 실행: {cur.tests[0].args?.length ? `./a.out ${cur.tests[0].args.join(" ")}` : "./a.out"}{cur.tests[0].stdin ? ` < 입력 ${JSON.stringify(cur.tests[0].stdin.slice(0, 60))}` : ""}</p>
                ) : null}
              </div>

              {cur.item.kind === "follow" ? (
                <div className="ld-follow">
                  <p>이 개념은 먼저 코드를 손으로 따라 쳐 보는 게 빨라요. 1단계를 마치면 자동으로 다음 문제로 넘어갑니다.</p>
                  <div className="ld-btns">
                    <Link className="btn primary lg" to={`/follow/${cur.item.ref}`}><Keyboard size={17} /> 따라하기 시작</Link>
                    <button className="btn lg" onClick={() => remove(cur.id)}><SkipForward size={16} /> 건너뛰기</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="ld-editor">
                    <Editor
                      path={`drill/${cur.id}.${cur.lang === "sh" ? "sh" : "c"}`}
                      language={cur.lang === "sh" ? "shell" : "c"}
                      value={code}
                      onChange={onChange}
                      theme={dark ? "vs-dark" : "vs"}
                      loading={<div className="ide-loading"><Loader2 size={18} className="spin" /> 에디터 불러오는 중…</div>}
                      options={{ fontSize: 14, fontFamily: "'JetBrains Mono', ui-monospace, monospace", minimap: { enabled: false }, scrollBeyondLastLine: false, tabSize: 4, automaticLayout: true, padding: { top: 8 } }}
                    />
                  </div>
                  <div className="ld-btns">
                    <button className="btn lg" onClick={run} disabled={out?.loading}>{out?.loading ? <Loader2 size={16} className="spin" /> : <Play size={16} />} 실행 <kbd>⌘↵</kbd></button>
                    <button className="btn primary lg" onClick={submit} disabled={!code.trim()}><Send size={16} /> 제출하고 다음 <kbd>⌘⇧↵</kbd></button>
                    <button className="btn ghost" onClick={() => remove(cur.id)} title="재생목록에서 빼기"><SkipForward size={16} /> 건너뛰기</button>
                  </div>
                  {out && (
                    <div className="ld-out">
                      {out.loading && <p className="muted small"><Loader2 size={14} className="spin" /> 실행 중…</p>}
                      {out.err && <p className="bad"><TriangleAlert size={14} /> {out.err}</p>}
                      {out.r && !out.r.compile.ok && <pre className="bad">{out.r.compile.output}</pre>}
                      {out.r?.compile.ok && out.r.cases.map((c, i) => (
                        <div key={i}>
                          {out.r!.compile.output && <pre className="warn">{out.r!.compile.output}</pre>}
                          <pre>{c.stdout || "(출력 없음)"}{c.stderr ? `\n[stderr] ${c.stderr}` : ""}{c.timeout ? "\n[시간 초과]" : c.signal ? `\n[시그널 ${c.signal}]` : c.exit ? `\n[종료 코드 ${c.exit}]` : ""}</pre>
                          {expect && <p className={`small ${sameOut(c.stdout, expect) ? "ok" : "bad"}`}>{sameOut(c.stdout, expect) ? "기대 출력과 같아요" : "기대 출력과 달라요"}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>

        <aside className="ld-side">
          <div className="ld-panel">
            <div className="ld-ph">
              <h3>재생목록 <span className="muted small num">{q.length}</span></h3>
              <button className="btn ghost" onClick={() => setAdding(!adding)}><ListPlus size={16} /> 추가</button>
            </div>
            {adding && (
              <div className="ld-lib">
                <div className="ld-lib-h"><span className="small muted">문제 은행에서 추가 (+ 는 맨 뒤, ▶ 는 바로 다음)</span><button className="icon-btn" onClick={() => setAdding(false)} aria-label="닫기"><X size={15} /></button></div>
                {LIBRARY.map((x) => (
                  <div key={x.kind + x.ref} className="ld-lib-row">
                    <span className="small">{x.title}{s.labs[x.ref]?.passed || s.follow[x.ref]?.lv ? <CircleCheck size={12} className="ok" /> : null}</span>
                    <button className="icon-btn" title="바로 다음에" onClick={() => enqueue([{ kind: x.kind, ref: x.ref, concept: x.concept, why: "직접 추가" }], "next")}><Play size={13} /></button>
                    <button className="icon-btn" title="맨 뒤에" onClick={() => enqueue([{ kind: x.kind, ref: x.ref, concept: x.concept, why: "직접 추가" }], "back")}><Plus size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <ol className="ld-q">
              {q.map(([id, it], i) => (
                <li
                  key={id}
                  className={`${i === 0 ? "now" : ""} ${drag === id ? "dragging" : ""}`}
                  draggable
                  onDragStart={(e) => { setDrag(id); e.dataTransfer.effectAllowed = "move"; }}
                  onDragEnd={() => setDrag(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); if (drag) moveTo(drag, i); setDrag(null); }}
                >
                  <GripVertical size={14} className="ld-grip" />
                  <span className="ld-qi">
                    <span className="ld-qt">{i === 0 && <b className="ld-nowtag">지금</b>}{it.kind === "gen" && <Bot size={12} />}{it.kind === "follow" && <Keyboard size={12} />} {titleOf(it)}</span>
                    {it.why && <span className="muted small">{it.why}</span>}
                  </span>
                  <span className="ld-qa">
                    {i > 0 && <button className="icon-btn" title="지금 풀기" onClick={() => playNow(id)}><Play size={13} /></button>}
                    {i > 0 && <button className="icon-btn" title="위로" onClick={() => moveTo(id, i - 1)}><ArrowUp size={13} /></button>}
                    {i < q.length - 1 && <button className="icon-btn" title="아래로" onClick={() => moveTo(id, i + 1)}><ArrowDown size={13} /></button>}
                    <button className="icon-btn" title="빼기" onClick={() => remove(id)}><Trash2 size={13} /></button>
                  </span>
                </li>
              ))}
            </ol>
            <button className="btn ghost wide" onClick={() => seed(3)}><Sparkles size={15} /> 약점 기반 추천 3개 더</button>
          </div>

          <div className="ld-panel">
            <h3>채점 기록</h3>
            {!history.length && <p className="muted small">제출하면 여기에 채점 결과가 쌓여요.</p>}
            <ul className="ld-h">
              {history.map(([hid, h]) => {
                const live = h.status === "grading" && isRunning(hid);
                const stale = h.status === "grading" && !live;
                return (
                  <li key={hid} className={open === hid ? "open" : ""}>
                    <button className="ld-hrow" onClick={() => setOpen(open === hid ? null : hid)}>
                      {live ? <Loader2 size={15} className="spin" /> : h.status === "done" ? (h.pass ? <CircleCheck size={15} className="ok" /> : <CircleX size={15} className="bad" />) : <TriangleAlert size={15} className="warn" />}
                      <span className="ld-ht">{h.title}</span>
                      <span className="num small">{live ? "채점 중" : h.status === "done" ? `${h.score}/10` : "실패"}</span>
                    </button>
                    {open === hid && (
                      <div className="ld-hd">
                        {h.tests && <p className="small muted">테스트 {h.tests}</p>}
                        {h.feedback && <p><Inline text={h.feedback} /></p>}
                        {h.fix && <p className="small"><b>고칠 점</b> <Inline text={h.fix} /></p>}
                        {!!h.weak?.length && <p className="small">약한 개념: {h.weak.map((c) => <span key={c} className="pill pill-weak">{CONCEPTS[c]}</span>)}</p>}
                        {!!h.added && <p className="small muted">→ 재생목록에 {h.added}문제 추가</p>}
                        {(h.err || stale) && <p className="small bad">{h.err || "채점이 끊겼어요(페이지를 닫았을 수 있음)"} <button className="lnk" onClick={() => regrade(hid)}>다시 채점</button></p>}
                        <details><summary className="small">제출한 코드</summary><pre className="ld-code">{h.code}</pre></details>
                        <button className="btn ghost" onClick={() => enqueue([{ kind: h.kind, ref: h.ref, task: h.task, concept: h.concept, why: "다시 풀기" }], "next")}><RotateCcw size={14} /> 다시 풀기</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>

      <div className="ld-toasts">
        {toasts.map(({ hid, h }) => (
          <button key={hid} className={`ld-toast ${h.status === "done" ? (h.pass ? "ok" : "no") : "err"}`} onClick={() => { setOpen(hid); setToasts((t) => t.filter((x) => x.hid !== hid)); }}>
            {h.status === "done" ? (h.pass ? <CircleCheck size={16} /> : <CircleX size={16} />) : <TriangleAlert size={16} />}
            <span>
              <b>채점 완료 · {h.title}</b>
              <span className="small">{h.status === "done" ? `${h.score}/10${h.added ? ` · 재생목록에 ${h.added}문제 추가` : ""}` : h.err}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
