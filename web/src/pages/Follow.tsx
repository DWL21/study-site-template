import { useEffect, useReducer, useRef, useState, type KeyboardEvent as RKE, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, CircleCheck, ChevronLeft, Eye, Keyboard, Loader2, Play, RotateCcw, Star, TriangleAlert } from "lucide-react";
import { FOLLOW_BY_ID, FOLLOWS, followCode, type Follow as F } from "../data/follow";
import { Inline } from "../md";
import { judge, type RunResult, type Verdict } from "../labGrade";
import { runOnServer } from "../lab";
import { addXp, getState, update, useProgress } from "../progress";

const LV = ["", "따라 쓰기", "빈칸 채우기", "외워 쓰기"];
const LV_SUB = ["", "코드가 다 보여요. 손에 익히기", "핵심 호출이 가려져 있어요", "설명만 보고 코드를 떠올려 쓰기"];

/** 키 → 칠 글자. 한글 자판 상태여도 자판 위치(e.code)로 영문을 얻는다. */
function keyChar(e: RKE): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.key === "Enter") return "\n";
  if (e.key === "Tab") return "\t";
  if (e.key.length === 1 && e.key.charCodeAt(0) < 128) return e.key;
  const m = /^Key([A-Z])$/.exec(e.code);
  if (m) return e.shiftKey ? m[1] : m[1].toLowerCase();
  return null;
}

/** 2단계에서 가릴 글자 위치 */
function blankSet(code: string, blanks: string[] = []) {
  const s = new Set<number>();
  for (const b of blanks) {
    let i = code.indexOf(b);
    while (i >= 0) { for (let k = 0; k < b.length; k++) s.add(i + k); i = code.indexOf(b, i + b.length); }
  }
  return s;
}

type TS = { step: number; pos: number; errs: number; typed: number; miss: number; errAt: Set<number>; shown: Set<number>; t0: number | null; tEnd: number | null; flash: number };
type Act = { t: "key"; ch: string; now: number } | { t: "reveal"; at?: number } | { t: "unflash" };
/** 줄 앞 들여쓰기 길이 (단계 시작 때 건너뜀) */
const lead = (c = "") => c.length - c.replace(/^ +/, "").length;
const init = (f: F): TS => ({ step: 0, pos: lead(f.steps[0].code), errs: 0, typed: 0, miss: 0, errAt: new Set(), shown: new Set(), t0: null, tEnd: null, flash: 0 });

/** 지금 단계에서 i 번째 글자를 가리는가 (2단계 = 핵심 토큰, 3단계 = 전부) */
function isHidden(f: F, lv: number, step: number, shown: Set<number>, i: number) {
  const c = f.steps[step]?.code ?? "";
  if (shown.has(i) || !/\S/.test(c[i] ?? "")) return false;
  return lv === 3 || (lv === 2 && blankSet(c, f.steps[step].blanks).has(i));
}
/** from 부터 공백 전까지 한 단어를 보이게 */
function wordFrom(c: string, from: number, shown: Set<number>) {
  const n = new Set(shown);
  for (let i = from; i < c.length && /\S/.test(c[i]); i++) n.add(i);
  return n;
}

export default function Follow() {
  const { id = "" } = useParams();
  const f = FOLLOW_BY_ID[id];
  const s = useProgress();
  const rec = s.follow[id];
  const [lv, setLvRaw] = useState(() => Math.min(3, (rec?.lv || 0) + 1));
  const [nonce, setNonce] = useState(0);
  const setLv = (n: number) => { setLvRaw(n); setNonce((x) => x + 1); };
  useEffect(() => { setLvRaw(Math.min(3, (getState().follow[id]?.lv || 0) + 1)); setNonce((x) => x + 1); }, [id]);
  if (!f) return <p>없는 따라하기입니다. <Link to="/lab">목록으로</Link></p>;
  return <Session key={`${id}-${nonce}`} f={f} lv={lv} setLv={setLv} />;
}

function Session({ f, lv, setLv }: { f: F; lv: number; setLv: (n: number) => void }) {
  const s = useProgress();
  const rec = s.follow[f.id];
  const [st, dispatch] = useReducer(reducer, f, init);
  const { step, pos, errs, typed, errAt, shown, t0, tEnd, flash } = st;
  const [focused, setFocused] = useState(false);
  const [run, setRun] = useState<{ loading?: boolean; r?: RunResult; v?: Verdict[]; err?: string }>({});
  const box = useRef<HTMLTextAreaElement>(null);
  const curRef = useRef<HTMLSpanElement>(null);
  // 사이트 헤더 바로 아래부터 화면 끝까지 (VS Code 처럼)
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const set = () => {
      const h = (document.querySelector("header.top") as HTMLElement | null)?.offsetHeight ?? 0;
      rootRef.current?.style.setProperty("--ide-top", `${h}px`);
    };
    set();
    addEventListener("resize", set);
    return () => removeEventListener("resize", set);
  }, []);

  const done = step >= f.steps.length;
  const code = done ? "" : f.steps[step].code;
  const hidden = (i: number) => isHidden(f, lv, step, shown, i);

  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => { curRef.current?.scrollIntoView({ block: "nearest" }); }, [pos, step]);
  useEffect(() => {
    if (!flash) return;
    const h = setTimeout(() => dispatch({ t: "unflash" }), 160);
    return () => clearTimeout(h);
  }, [flash]);

  function reducer(s: TS, a: Act): TS {
    if (a.t === "unflash") return { ...s, flash: 0 };
    if (s.step >= f.steps.length) return s;
    const c = f.steps[s.step].code;
    if (a.t === "reveal") return { ...s, shown: wordFrom(c, a.at ?? s.pos, s.shown) };
    const t0 = s.t0 ?? a.now;
    let p = s.pos;
    if (a.ch === "\t") {
      // Tab: 들여쓰기 공백을 건너뛴다
      if (c[p] !== " ") return s;
      while (c[p] === " ") p++;
      return { ...s, t0, pos: p };
    }
    if (a.ch !== c[p]) {
      const miss = s.miss + 1;
      const errAt = new Set(s.errAt).add(p);
      const shown = miss >= 2 && isHidden(f, lv, s.step, s.shown, p) ? wordFrom(c, p, s.shown) : s.shown;
      return { ...s, t0, errs: s.errs + 1, errAt, miss, shown, flash: s.flash + 1 };
    }
    p++;
    if (a.ch === "\n") while (c[p] === " ") p++; // 자동 들여쓰기
    const typed = s.typed + 1;
    if (p >= c.length) {
      const step = s.step + 1;
      return { ...s, t0, typed, step, pos: lead(f.steps[step]?.code), miss: 0, shown: new Set(), errAt: new Set(), tEnd: step >= f.steps.length ? a.now : null };
    }
    return { ...s, t0, typed, pos: p, miss: 0 };
  }

  const type = (ch: string) => dispatch({ t: "key", ch, now: Date.now() });
  const revealWord = (at: number) => dispatch({ t: "reveal", at });

  // 다 쳤으면 기록하고 실제로 컴파일·실행
  useEffect(() => {
    if (!tEnd || !t0) return;
    const acc = Math.round((typed / (typed + errs)) * 100);
    const cpm = Math.round(typed / Math.max(1 / 60, (tEnd - t0) / 60000));
    update((g) => {
      const r = g.follow[f.id] || { lv: 0, reps: 0, acc: 0, cpm: 0, at: 0 };
      const first = lv > r.lv;
      g.follow[f.id] = { lv: Math.max(r.lv, lv), reps: r.reps + 1, acc: lv > r.lv ? acc : lv === r.lv ? Math.max(r.acc, acc) : r.acc, cpm: Math.max(r.cpm, cpm), at: tEnd };
      addXp(g, first ? 5 * lv : 2);
    });
    setRun({ loading: true });
    const files: Record<string, string> = {};
    for (const x of f.files || []) files[x.name] = x.content;
    files[f.lang === "sh" ? "main.sh" : "main.c"] = followCode(f);
    runOnServer({ files, cases: f.tests.map((t) => ({ stdin: t.stdin ?? "", args: t.args ?? [] })), timeout: 3 })
      .then((r) => setRun({ r, v: r.compile.ok ? f.tests.map((t, i) => judge(t, r.cases[i])) : undefined }))
      .catch((e: Error) => setRun({ err: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tEnd]);

  const onKeyDown = (e: RKE<HTMLTextAreaElement>) => {
    if (e.key === "Escape") { box.current?.blur(); return; }
    const c = keyChar(e);
    if (c === null) return;
    e.preventDefault();
    type(c);
  };
  // 모바일 키보드처럼 keydown 에 글자가 안 실려 오는 경우
  const onInput = () => {
    const el = box.current;
    if (!el) return;
    for (const c of el.value) if (c.charCodeAt(0) < 128) type(c);
    el.value = "";
  };

  const elapsed = (tEnd ?? Date.now()) - (t0 ?? Date.now());
  const [, tick] = useState(0);
  useEffect(() => {
    if (!t0 || tEnd) return;
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, [t0, tEnd]);
  const acc = typed + errs ? Math.round((typed / (typed + errs)) * 100) : 100;
  const cpm = elapsed > 2000 ? Math.round(typed / (elapsed / 60000)) : 0;

  // 코드 화면: 헤더(미리 채움) + 끝낸 단계 + 지금 단계(글자별) → 줄 단위로 나눠 줄 번호를 붙인다
  type Seg = { t: string; cls: string; cur?: boolean; k: string };
  const segs: Seg[] = [];
  segs.push({ t: f.head, cls: "fl-pre", k: "h" });
  segs.push({ t: f.steps.slice(0, Math.min(step, f.steps.length)).map((x) => x.code).join(""), cls: "fl-done", k: "d" });
  if (!done) {
    for (let i = 0; i < code.length; i++) {
      const c = code[i];
      let cls = i < pos ? "fl-ok" : hidden(i) ? "fl-hid" : "fl-ghost";
      if (i < pos && errAt.has(i)) cls += " fl-erred";
      if (i === pos) cls += flash ? " fl-cur fl-flash" : " fl-cur";
      const glyph = i >= pos && hidden(i) ? (lv === 2 ? "_" : "·") : c === "\n" && i === pos ? "↵\n" : c;
      segs.push({ t: glyph, cls, cur: i === pos, k: `c${i}` });
    }
  }
  const lines: { nodes: ReactNode[]; cur: boolean }[] = [{ nodes: [], cur: false }];
  for (const sg of segs) {
    const parts = sg.t.split("\n");
    parts.forEach((part, j) => {
      if (j > 0) lines.push({ nodes: [], cur: false });
      const L = lines[lines.length - 1];
      if (part) L.nodes.push(<span key={`${sg.k}-${j}`} ref={sg.cur && j === 0 ? curRef : undefined} className={sg.cls}>{part}</span>);
      if (sg.cur && j === 0) L.cur = true;
    });
  }
  if (lines.length > 1 && !lines[lines.length - 1].nodes.length && !lines[lines.length - 1].cur) lines.pop();

  const nextLv = Math.min(3, lv + 1);
  const passed = run.v?.every((v) => v.ok);
  const idx = FOLLOWS.findIndex((x) => x.id === f.id);
  const nextF = FOLLOWS[idx + 1];
  const file = f.lang === "sh" ? "main.sh" : "main.c";
  const curLine = lines.findIndex((l) => l.cur) + 1;

  return (
    <div className="flx" ref={rootRef}>
      <div className="flx-top">
        <Link to="/lab" className="flx-back"><ChevronLeft size={15} /> 실습</Link>
        <b className="flx-title">{f.title}</b>
        <div className="flx-lvs">
          {[1, 2, 3].map((n) => (
            <button key={n} className={n === lv ? "on" : ""} onClick={() => setLv(n)} title={LV_SUB[n]}>
              <Star size={12} fill={(rec?.lv || 0) >= n ? "currentColor" : "none"} /> {n}. {LV[n]}
            </button>
          ))}
        </div>
      </div>

      <div className="flx-body">
        <aside className="flx-side">
          <div className="flx-side-h">설명</div>
          <p className="flx-intro"><Inline text={f.intro} /></p>
          <ol className="flx-steps">
            {f.steps.map((x, i) => (
              <li key={i} className={i < step ? "past" : i === step ? "now" : "later"}>
                <span className="flx-sn">{i < step ? <CircleCheck size={14} /> : i + 1}</span>
                <span><Inline text={x.say} /></span>
              </li>
            ))}
          </ol>
          <p className="flx-tip"><Keyboard size={13} /> {LV_SUB[lv]}. 헤더는 미리 채워져 있어요. Enter 후 들여쓰기는 자동, 틀린 글자는 들어가지 않아요.{lv > 1 && " 가려진 곳에서 두 번 틀리면 다음 단어가 보여요."}</p>
          {!done && lv > 1 && <button className="flx-hint" onClick={() => { revealWord(pos); box.current?.focus(); }}><Eye size={14} /> 다음 단어 보기</button>}
        </aside>

        <section className="flx-main">
          <div className="flx-tabs"><span className="flx-tab on">{file}</span></div>
          <div className={`flx-editor ${focused || done ? "" : "blur"}`} onClick={() => box.current?.focus()}>
            <div className="flx-lines">
              {lines.map((l, i) => (
                <div key={i} className={`flx-line ${l.cur ? "cur" : ""}`}>
                  <span className="flx-ln">{i + 1}</span>
                  <span className="flx-lc">{l.nodes.length ? l.nodes : " "}</span>
                </div>
              ))}
              {!done && step < f.steps.length - 1 && (
                <div className="flx-line"><span className="flx-ln" /><span className="flx-lc fl-more">{f.lang === "sh" ? "# " : "/* "}다음 단계 {f.steps.length - step - 1}개{f.lang === "sh" ? "" : " */"}</span></div>
              )}
            </div>
            {!done && !focused && <span className="fl-paused">여기를 눌러 이어서 치기</span>}
          </div>
          <textarea
            ref={box}
            className="fl-input"
            onKeyDown={onKeyDown}
            onInput={onInput}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="코드 입력"
          />

          {done && (
            <div className="flx-panel">
              <div className="flx-panel-h">
                <span className="on">결과</span>
                <span className="flx-panel-s"><CircleCheck size={14} /> {LV[lv]} 완료 · 정확도 {acc}% · {cpm} 타/분 · {Math.round(elapsed / 1000)}초 · 오타 {errs}</span>
              </div>
              <div className="flx-panel-b">
                {run.loading && <p><Loader2 size={14} className="spin" /> 친 코드를 Linux 에서 컴파일·실행하는 중…</p>}
                {run.err && <p className="bad"><TriangleAlert size={14} /> {run.err}</p>}
                {run.r && !run.r.compile.ok && <pre className="bad">{run.r.compile.output}</pre>}
                {run.r?.compile.ok && (
                  <>
                    <p className={passed ? "ok" : "bad"}><Play size={13} /> $ ./{f.lang === "sh" ? "main.sh" : "a.out"}{f.tests[0]?.args?.length ? ` ${f.tests[0].args.join(" ")}` : ""} {passed ? "— 기대 출력과 같아요" : `— ${run.v?.map((v) => v.reason).join(", ")}`}</p>
                    <pre>{run.r.cases.map((c) => c.stdout + (c.stderr ? `\n[stderr] ${c.stderr}` : "")).join("\n---\n") || "(출력 없음)"}</pre>
                  </>
                )}
                <div className="flx-actions">
                  {lv < 3 && <button className="btn primary" onClick={() => setLv(nextLv)} autoFocus>{nextLv}단계 {LV[nextLv]} <ArrowRight size={16} /></button>}
                  <button className="btn" onClick={() => setLv(lv)}><RotateCcw size={15} /> 다시</button>
                  {f.lab && <Link className="btn" to={`/lab/${f.lab}`}>실습 문제로 직접 짜기 <ArrowRight size={15} /></Link>}
                  {nextF && <Link className="btn ghost" to={`/follow/${nextF.id}`}>다음: {nextF.title}</Link>}
                </div>
              </div>
            </div>
          )}

          <div className="flx-status">
            <span>{f.lang === "sh" ? "Shell Script" : "C"}</span>
            <span>단계 {Math.min(step + 1, f.steps.length)}/{f.steps.length}</span>
            <span>줄 {curLine || lines.length}</span>
            <span>정확도 {acc}%</span>
            <span>{cpm} 타/분</span>
            <span>{Math.floor(elapsed / 1000)}초</span>
          </div>
        </section>
      </div>
    </div>
  );
}
