import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import Editor, { type OnMount } from "@monaco-editor/react";
import {
  BookOpen, Check, ChevronLeft, ChevronRight, CircleCheck, Eye, FileCode2, FileText, FlaskConical, Lightbulb, Loader2,
  Lock, Play, RotateCcw, Send, SquareTerminal, Keyboard, X,
} from "lucide-react";
import { LAB_BY_ID, LABS } from "../data/labs";
import { UNIT_BY_ID } from "../data/lessons";
import { Md } from "../md";
import { expectText, SIG, type RunResult, type Verdict } from "../labGrade";
import { filesFor, loadCode, mainName, runOnServer, saveLocal, saveSynced, starter, submit } from "../lab";
import { useProgress } from "../progress";
import { runRequest } from "../labGrade";
import FollowUp from "../components/FollowUp";

type Side = "problem" | "files";
type PanelTab = "terminal" | "tests" | "input";
type Term = { kind: "cmd" | "out" | "err" | "info" | "ok" | "bad"; text: string };

const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";

export default function LabIde() {
  const { id = "" } = useParams();
  const lab = LAB_BY_ID[id];
  const nav = useNavigate();
  const s = useProgress();
  const rec = s.labs[id];

  const [code, setCodeState] = useState(() => (lab ? loadCode(lab) : ""));
  // 실행·채점은 렌더를 기다리지 않고 항상 최신 코드를 쓴다
  const codeRef = useRef(code);
  const setCode = (c: string) => { codeRef.current = c; setCodeState(c); };
  const MAIN = lab ? mainName(lab) : "main.c";
  const isSh = lab?.lang === "sh";
  const SOL = isSh ? "solution.sh" : "solution.c";
  const [open, setOpen] = useState<string[]>([MAIN]);
  const [active, setActive] = useState(MAIN);
  const [side, setSide] = useState<Side | null>(() => (innerWidth < 768 ? null : "problem"));
  const [panel, setPanel] = useState<PanelTab>("terminal");
  const [panelH, setPanelH] = useState(() => Math.round(innerHeight * 0.32));
  const [term, setTerm] = useState<Term[]>([{ kind: "info", text: `${mod}+Enter 로 실행, ${mod}+Shift+Enter 로 채점합니다.` }]);
  const [busy, setBusy] = useState<"run" | "submit" | null>(null);
  const [verdicts, setVerdicts] = useState<{ v: Verdict[]; r: RunResult } | null>(null);
  const [openTest, setOpenTest] = useState<number | null>(null);
  const [stdin, setStdin] = useState(() => lab?.tests[0]?.stdin ?? "");
  const [args, setArgs] = useState(() => (lab?.tests[0]?.args ?? []).join(" "));
  const [hints, setHints] = useState(0);
  const [pos, setPos] = useState({ ln: 1, col: 1 });
  const [dark, setDark] = useState(isDark);
  const ctrl = useRef<AbortController | null>(null);
  const syncTimer = useRef<number | undefined>(undefined);
  const actions = useRef({ run: () => {}, submit: () => {} });

  // 사이트 헤더 바로 아래부터 화면 끝까지
  const ideRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const set = () => {
      const h = (document.querySelector("header.top") as HTMLElement | null)?.offsetHeight ?? 0;
      ideRef.current?.style.setProperty("--ide-top", `${h}px`);
    };
    set();
    addEventListener("resize", set);
    return () => removeEventListener("resize", set);
  }, []);

  // 테마가 바뀌면 에디터도
  useEffect(() => {
    const ob = new MutationObserver(() => setDark(isDark()));
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => setDark(isDark());
    mq.addEventListener("change", f);
    return () => { ob.disconnect(); mq.removeEventListener("change", f); };
  }, []);

  // 문제가 바뀌면 상태 초기화
  useEffect(() => {
    if (!lab) return;
    setCode(loadCode(lab)); setOpen([MAIN]); setActive(MAIN); setVerdicts(null); setHints(0);
    setStdin(lab.tests[0]?.stdin ?? ""); setArgs((lab.tests[0]?.args ?? []).join(" "));
    setTerm([{ kind: "info", text: `${mod}+Enter 로 실행, ${mod}+Shift+Enter 로 채점합니다.` }]);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onChange = (v: string | undefined) => {
    if (!lab || active !== MAIN) return;
    const c = v ?? "";
    setCode(c);
    saveLocal(lab, c);
    clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => saveSynced(lab, c), 2000);
  };
  useEffect(() => () => clearTimeout(syncTimer.current), []);

  const fileContent = useCallback((name: string) => {
    if (!lab) return "";
    if (name === MAIN) return code;
    if (name === "solution.c" || name === "solution.sh") return lab.solution;
    return lab.files.find((f) => f.name === name)?.content ?? "";
  }, [lab, code]);

  const openFile = (name: string) => {
    setOpen((o) => (o.includes(name) ? o : [...o, name]));
    setActive(name);
    if (innerWidth < 768) setSide(null);
  };
  const closeFile = (name: string) => {
    if (name === MAIN) return;
    setOpen((o) => o.filter((x) => x !== name));
    if (active === name) setActive(MAIN);
  };

  const parseArgs = (a: string) => (a.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((x) => x.replace(/^["']|["']$/g, ""));

  const run = async () => {
    if (!lab || busy) return;
    setBusy("run"); setPanel("terminal");
    const argv = parseArgs(args);
    const lines: Term[] = [
      ...(isSh ? [] : [{ kind: "cmd" as const, text: "$ gcc -std=gnu11 -O2 -Wall -pthread -o main main.c" }]),
    ];
    setTerm([...lines, { kind: "info", text: "컴파일·실행 중…" }]);
    ctrl.current = new AbortController();
    try {
      const r = await runOnServer(runRequest(lab, filesFor(lab, codeRef.current), [{ stdin, args: argv }]), ctrl.current.signal);
      if (r.compile.output) lines.push({ kind: r.compile.ok ? "info" : "err", text: r.compile.output.trimEnd() });
      if (!r.compile.ok) lines.push({ kind: "bad", text: "컴파일 실패" });
      else {
        const c = r.cases[0];
        lines.push({ kind: "cmd", text: `$ ${isSh ? "bash main.sh" : "./main"}${argv.length ? " " + argv.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ") : ""}${stdin ? " < stdin" : ""}` });
        if (c.stdout) lines.push({ kind: "out", text: c.stdout.replace(/\n$/, "") });
        if (c.stderr) lines.push({ kind: "err", text: c.stderr.replace(/\n$/, "") });
        if (c.timeout) lines.push({ kind: "bad", text: `시간 초과 (${lab.timeout ?? 3}초) — 무한 루프나, 닫지 않은 pipe 끝에서 기다리는 중일 수 있어요` });
        else if (c.signal) lines.push({ kind: "bad", text: `[시그널 ${c.signal}${SIG[c.signal] ? ` ${SIG[c.signal]}` : ""}] ${c.ms}ms` });
        else lines.push({ kind: c.exit === 0 ? "ok" : "bad", text: `[exit ${c.exit}] ${c.ms}ms` });
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") lines.push({ kind: "bad", text: (e as Error).message });
    } finally {
      setTerm(lines); setBusy(null);
    }
  };

  const doSubmit = async () => {
    if (!lab || busy) return;
    setBusy("submit"); setPanel("tests"); setVerdicts(null);
    ctrl.current = new AbortController();
    try {
      const { result, verdicts: v } = await submit(lab, codeRef.current, ctrl.current.signal);
      setVerdicts({ v, r: result });
      const first = v.findIndex((x) => !x.ok);
      setOpenTest(first >= 0 ? first : null);
    } catch (e) {
      if ((e as Error).name !== "AbortError") { setPanel("terminal"); setTerm([{ kind: "bad", text: (e as Error).message }]); }
    } finally {
      setBusy(null);
    }
  };
  actions.current = { run, submit: doSubmit };

  const onMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => actions.current.run());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => actions.current.submit());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { if (lab) saveSynced(lab, editor.getValue()); });
    editor.onDidChangeCursorPosition((e) => setPos({ ln: e.position.lineNumber, col: e.position.column }));
  };

  // 에디터 밖에서도 단축키
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); (e.shiftKey ? actions.current.submit : actions.current.run)(); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, []);

  // 패널 높이 드래그
  const drag = (e: React.PointerEvent) => {
    const y0 = e.clientY, h0 = panelH;
    const move = (ev: PointerEvent) => setPanelH(Math.max(90, Math.min(innerHeight - 220, h0 - (ev.clientY - y0))));
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };

  const idx = LABS.findIndex((l) => l.id === id);
  const prev = LABS[idx - 1], next = LABS[idx + 1];
  const passCount = verdicts ? verdicts.v.filter((x) => x.ok).length : null;
  const allPass = verdicts && passCount === lab?.tests.length;
  const context = useMemo(() => lab ? [
    `실습 문제: ${lab.title}`, lab.statement, `학생의 현재 ${MAIN}:\n${code}`,
    verdicts ? `최근 채점: ${verdicts.v.map((x, i) => `${lab.tests[i].name} ${x.ok ? "통과" : "실패(" + x.reason + ")"}`).join(", ")}` : "",
  ].filter(Boolean).join("\n\n") : "", [lab, code, verdicts]);

  if (!lab) return <Navigate to="/lab" replace />;
  const u = UNIT_BY_ID[lab.unit];
  const readonly = active !== MAIN;

  return (
    <div ref={ideRef} className={`ide ${dark ? "ide-dark" : "ide-light"}`}>
      {/* 제목 줄 */}
      <div className="ide-title">
        <Link to="/lab" className="ide-back"><ChevronLeft size={16} /> 실습</Link>
        <span className="ide-name">{lab.title}{rec?.passed && <CircleCheck size={15} className="ok" />}</span>
        <span className="ide-grow" />
        <button className="ide-btn" onClick={run} disabled={!!busy} title={`실행 (${mod}+Enter)`}>
          {busy === "run" ? <Loader2 size={15} className="spin" /> : <Play size={15} />} 실행
        </button>
        <button className="ide-btn primary" onClick={doSubmit} disabled={!!busy} title={`채점 (${mod}+Shift+Enter)`}>
          {busy === "submit" ? <Loader2 size={15} className="spin" /> : <Send size={15} />} 채점
        </button>
      </div>

      <div className="ide-body">
        {/* 액티비티 바 */}
        <nav className="ide-act">
          <button className={side === "problem" ? "on" : ""} onClick={() => setSide(side === "problem" ? null : "problem")} title="문제"><BookOpen size={22} /></button>
          <button className={side === "files" ? "on" : ""} onClick={() => setSide(side === "files" ? null : "files")} title="탐색기"><FileCode2 size={22} /></button>
          <span className="ide-grow" />
          {prev && <button onClick={() => nav(`/lab/${prev.id}`)} title={`이전: ${prev.title}`}><ChevronLeft size={20} /></button>}
          {next && <button onClick={() => nav(`/lab/${next.id}`)} title={`다음: ${next.title}`}><ChevronRight size={20} /></button>}
        </nav>

        {/* 사이드바 */}
        {side && (
          <aside className="ide-side">
            {side === "problem" ? (
              <div className="ide-problem">
                <div className="ide-side-h">문제</div>
                <p className="ide-meta">{u ? `${u.no}강 ${u.title}` : ""} · {["", "기초", "보통", "도전"][lab.level]}</p>
                <h2>{lab.title}</h2>
                <Md src={lab.statement} />
                <h3><FlaskConical size={15} /> 테스트 {lab.tests.length}개</h3>
                <ul className="ide-tests-mini">
                  {lab.tests.map((t, i) => (
                    <li key={i}>
                      {verdicts ? (verdicts.v[i].ok ? <Check size={13} className="ok" /> : <X size={13} className="bad" />) : <span className="dotm" />}
                      {t.name}{t.args?.length ? <code>{t.args.join(" ")}</code> : null}
                    </li>
                  ))}
                </ul>
                <div className="ide-hints">
                  {lab.hints.slice(0, hints).map((h, i) => (
                    <div key={i} className="ide-hint"><Lightbulb size={14} /><div><Md src={h} /></div></div>
                  ))}
                  {hints < lab.hints.length && (
                    <button className="ide-link" onClick={() => setHints(hints + 1)}><Lightbulb size={14} /> 힌트 {hints + 1}/{lab.hints.length} 보기</button>
                  )}
                  <button className="ide-link" onClick={() => openFile(SOL)}><Eye size={14} /> 모범 풀이 열기 ({SOL})</button>
                </div>
                <FollowUp refKey={`lab:${lab.id}`} title={`실습 · ${lab.title}`} context={context}
                  suggestions={[
                    verdicts?.v.some((test) => !test.ok)
                      ? "실패한 테스트에서 기대 결과와 제 코드가 처음으로 달라지는 지점은 어디인가요?"
                      : "이 실습에서 입력부터 출력까지 어떤 순서로 구현하면 되나요?",
                    "제 코드에서 놓치기 쉬운 경계 조건 하나와 확인할 테스트를 알려 주세요.",
                    "이 실습에서 익혀야 할 핵심 개념과 시험에서 자주 하는 실수를 알려 주세요.",
                  ]}
                />
              </div>
            ) : (
              <div className="ide-files">
                <div className="ide-side-h">탐색기</div>
                <div className="ide-folder">▾ {lab.id}</div>
                {lab.files.map((f) => (
                  <button key={f.name} className={`ide-file ${active === f.name ? "on" : ""}`} onClick={() => openFile(f.name)}>
                    {/\.(c|sh)$/.test(f.name) ? <FileCode2 size={15} className="c" /> : <FileText size={15} />} {f.name}
                    {f.readonly && <Lock size={12} className="lock" />}
                  </button>
                ))}
                <button className={`ide-file ${active === SOL ? "on" : ""}`} onClick={() => openFile(SOL)}>
                  <FileCode2 size={15} className="c" /> {SOL} <Lock size={12} className="lock" />
                </button>
                <button className="ide-link reset" onClick={() => { if (confirm(`${MAIN} 를 시작 코드로 되돌릴까요? 지금 코드는 사라집니다.`)) { const c = starter(lab); setCode(c); saveLocal(lab, c); saveSynced(lab, c); } }}>
                  <RotateCcw size={13} /> {MAIN} 초기화
                </button>
              </div>
            )}
          </aside>
        )}

        {/* 에디터 + 패널 */}
        <section className="ide-main">
          <div className="ide-tabs">
            {open.map((n) => (
              <div key={n} className={`ide-tab ${active === n ? "on" : ""}`} onClick={() => setActive(n)}>
                {/\.(c|sh)$/.test(n) ? <FileCode2 size={14} className="c" /> : <FileText size={14} />} {n}
                {n !== MAIN && <button onClick={(e) => { e.stopPropagation(); closeFile(n); }} aria-label="닫기"><X size={13} /></button>}
              </div>
            ))}
          </div>
          <div className="ide-editor">
            <Editor
              path={`${lab.id}/${active}`}
              language={active.endsWith(".c") ? "c" : active.endsWith(".sh") ? "shell" : "plaintext"}
              value={fileContent(active)}
              onChange={onChange}
              onMount={onMount}
              theme={dark ? "vs-dark" : "vs"}
              loading={<div className="ide-loading"><Loader2 size={18} className="spin" /> 에디터 불러오는 중…</div>}
              options={{
                readOnly: readonly,
                fontSize: 14,
                fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                minimap: { enabled: innerWidth > 1100 },
                scrollBeyondLastLine: false,
                tabSize: 4,
                automaticLayout: true,
                renderWhitespace: "selection",
                smoothScrolling: true,
                padding: { top: 8 },
              }}
            />
          </div>

          <div className="ide-split" onPointerDown={drag} />
          <div className="ide-panel" style={{ height: panelH }}>
            <div className="ide-ptabs">
              <button className={panel === "terminal" ? "on" : ""} onClick={() => setPanel("terminal")}><SquareTerminal size={14} /> 터미널</button>
              <button className={panel === "tests" ? "on" : ""} onClick={() => setPanel("tests")}>
                <FlaskConical size={14} /> 테스트{passCount !== null && <span className={`badge ${allPass ? "ok" : "bad"}`}>{passCount}/{lab.tests.length}</span>}
              </button>
              <button className={panel === "input" ? "on" : ""} onClick={() => setPanel("input")}><Keyboard size={14} /> 입력</button>
            </div>
            <div className="ide-pbody">
              {panel === "terminal" && (
                <pre className="ide-term">
                  {term.map((t, i) => <div key={i} className={`t-${t.kind}`}>{t.text}</div>)}
                </pre>
              )}
              {panel === "tests" && (
                <div className="ide-tests">
                  {busy === "submit" && <p className="ide-dim"><Loader2 size={14} className="spin" /> 테스트 {lab.tests.length}개를 실행하는 중…</p>}
                  {!busy && !verdicts && <p className="ide-dim">채점을 누르면 테스트 결과가 여기 나와요.</p>}
                  {verdicts && !verdicts.r.compile.ok && <pre className="ide-term"><div className="t-err">{verdicts.r.compile.output}</div></pre>}
                  {verdicts && allPass && <p className="ide-pass"><CircleCheck size={16} /> 모든 테스트 통과! {next && <button className="ide-link" onClick={() => nav(`/lab/${next.id}`)}>다음 문제 →</button>}</p>}
                  {verdicts && verdicts.r.compile.ok && lab.tests.map((t, i) => {
                    const v = verdicts.v[i], c = verdicts.r.cases[i];
                    return (
                      <div key={i} className={`ide-test ${v.ok ? "ok" : "bad"}`}>
                        <button className="ide-test-h" onClick={() => setOpenTest(openTest === i ? null : i)}>
                          {v.ok ? <Check size={14} /> : <X size={14} />} {t.name}
                          <span className="ide-dim">{v.ok ? "" : v.reason}{c ? ` · ${c.ms}ms` : ""}</span>
                        </button>
                        {openTest === i && c && (
                          <div className="ide-test-b">
                            {(t.args?.length || t.stdin) && (
                              <div><b>입력</b><pre>{t.args?.length ? `인자: ${t.args.join(" ")}\n` : ""}{t.stdin ? `stdin:\n${t.stdin}` : ""}</pre></div>
                            )}
                            <div className="ide-cmp">
                              <div><b>기대 출력</b><pre>{expectText(t.check)}{t.exit ? `\n(종료 코드 ${t.exit})` : ""}</pre></div>
                              <div><b>내 출력</b><pre>{c.stdout || "(없음)"}</pre></div>
                            </div>
                            {c.stderr && <div><b>stderr</b><pre className="t-err">{c.stderr}</pre></div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {panel === "input" && (
                <div className="ide-input">
                  <label>명령줄 인자 <span className="ide-dim">(./main 뒤에 붙는 것, 공백 구분)</span></label>
                  <input value={args} onChange={(e) => setArgs(e.target.value)} placeholder="예: input.txt -l" spellCheck={false} />
                  <label>표준 입력 (stdin)</label>
                  <textarea value={stdin} onChange={(e) => setStdin(e.target.value)} rows={5} spellCheck={false} />
                  <div className="ide-presets">
                    테스트 입력 불러오기:
                    {lab.tests.map((t, i) => (
                      <button key={i} className="ide-chip" onClick={() => { setStdin(t.stdin ?? ""); setArgs((t.args ?? []).join(" ")); }}>{t.name}</button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 상태 표시줄 */}
      <footer className="ide-status">
        <span>{isSh ? "Shell · bash" : "C · gcc -std=gnu11 -O2 -pthread"}</span>
        <span>Linux (Docker, 네트워크 없음)</span>
        <span className="ide-grow" />
        {readonly && <span><Lock size={11} /> 읽기 전용</span>}
        <span>Ln {pos.ln}, Col {pos.col}</span>
        {rec && <span>{rec.passed ? "✓ 통과" : `최고 ${rec.best}/${rec.total}`} · 시도 {rec.tries}</span>}
      </footer>
    </div>
  );
}
