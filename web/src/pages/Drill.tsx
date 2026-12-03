import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calculator, Check, Crosshair, Flame, HelpCircle, Layers, Lightbulb, Repeat, RotateCcw, Shuffle, Sparkles, Target, X } from "lucide-react";
import { Inline, Md } from "../md";
import { GEN_TOPICS } from "../drill/gens";
import { useProgress } from "../progress";
import FollowUp from "../components/FollowUp";
import {
  correctPick, grade, gradePreview, reviewStats, counter, isCorrect, isWeak, masteryOf, nextItem, record, TOPIC_BY_ID, TOPICS,
  type Cfg, type Item, type Mode,
} from "../drill/engine";
import { fmtGap, type Grade } from "../drill/srs";

const GRADE_LABEL: Record<Grade, string> = { again: "다시", hard: "어려움", good: "보통", easy: "쉬움" };

type Done = { it: Item; pick: string; ok: boolean };

/** 꼬리 질문 때 Codex 에 넘길 문제 맥락 */
function drillContext(it: Item, pick: string, topic = "") {
  const label = (l: string) => (it.qid ? l : String(it.opts.findIndex((o) => o.l === l) + 1));
  return [
    `주제: ${topic} (객관식 N제${it.qid ? "" : " · 자동 생성 계산 문제"})`,
    `문제: ${it.q}`,
    it.x ? `제시 코드:\n${it.x.trimEnd()}` : "",
    "보기와 해설:",
    ...it.opts.map((o) => `${label(o.l)}. ${o.text}  [${o.ok ? "정답" : "오답"}] ${o.why}`),
    `정답: ${[...correctPick(it)].map(label).join(", ")}`,
    `핵심: ${it.p}`,
    `학생의 선택: ${pick ? [...pick].map(label).join(", ") : "모르겠음(답을 고르지 못함)"}`,
  ].filter(Boolean).join("\n");
}

const MODES: { id: Mode; label: string; sub: string; icon: typeof Target }[] = [
  { id: "auto", label: "추천", sub: "약점·빈출 위주로 자동", icon: Sparkles },
  { id: "weak", label: "약점만", sub: "숙련도 낮은 주제", icon: Crosshair },
  { id: "calc", label: "계산 문제", sub: "숫자가 바뀌는 계산", icon: Calculator },
  { id: "concept", label: "개념 객관식", sub: "강의별 기출형", icon: Layers },
  { id: "review", label: "복습", sub: "복습 시점이 된 문제", icon: Repeat },
];
const COUNTS = [10, 20, 50, 0];

export default function Drill() {
  const s = useProgress();
  const [phase, setPhase] = useState<"setup" | "run" | "done">("setup");
  const [cfg, setCfg] = useState<Cfg>({ mode: "auto" });
  const [count, setCount] = useState(20);
  const [hist, setHist] = useState<Done[]>([]);
  const [cur, setCur] = useState<Item | null>(null);
  const [pick, setPick] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [retry, setRetry] = useState<Item[]>([]);
  const [total, setTotal] = useState(20);

  const rv = reviewStats(s);
  const queueN = rv.total;
  const dueN = rv.due;

  const advance = useCallback((h: Done[], rq: Item[], total: number, conf: Cfg) => {
    if (total && h.length >= total) { setPhase("done"); setCur(null); return; }
    let it: Item | null = null;
    if (rq.length) { it = rq[0]; setRetry(rq.slice(1)); }
    else it = nextItem(conf, h.map((d) => d.it.key));
    if (!it) { setPhase("done"); setCur(null); return; }
    setCur(it); setPick(""); setRevealed(false);
    window.scrollTo({ top: 0 });
  }, []);

  const start = (conf: Cfg, rq: Item[] = []) => {
    const t = rq.length || count;
    setCfg(conf); setHist([]); setPhase("run"); setTotal(t);
    advance([], rq, t, conf);
  };

  const submit = useCallback((p: string) => {
    if (!cur || revealed || !p) return;
    const ok = record(cur, p);
    setPick(p); setRevealed(true);
    setHist((h) => [...h, { it: cur, pick: p, ok }]);
  }, [cur, revealed]);

  /** 모르겠음: 오답으로 기록(오답 노트·유사 문제 반영)하고 정답·해설을 바로 보여 준다 */
  const dontKnow = useCallback(() => {
    if (!cur || revealed) return;
    record(cur, "");
    setPick(""); setRevealed(true);
    setHist((h) => [...h, { it: cur, pick: "", ok: false }]);
  }, [cur, revealed]);

  /** 다음 문제로. 맞힌 문제는 체감 난이도(g)로 다음 복습 시점을 정한다 */
  const next = useCallback((g: Grade = "good") => {
    const last = hist[hist.length - 1];
    if (last?.ok) grade(last.it, g);
    advance(hist, retry, total, cfg);
  }, [advance, hist, retry, total, cfg]);

  const toggle = useCallback((l: string) => {
    if (!cur || revealed) return;
    if (cur.k === 1 && !cur.all) return submit(l); // 하나 고르는 문제는 누르는 순간 채점
    setPick((p) => (p.includes(l) ? p.replace(l, "") : [...p + l].sort().join("")));
  }, [cur, revealed, submit]);

  useEffect(() => {
    if (phase !== "run") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest?.("input,textarea")) return;
      const k = e.key.toUpperCase();
      const idx = "12345".indexOf(k) >= 0 ? "12345".indexOf(k) : "ABCDE".indexOf(k);
      if (!revealed && cur && idx >= 0 && idx < cur.opts.length) { e.preventDefault(); toggle(cur.opts[idx].l); }
      else if (revealed && cur && isCorrect(cur, pick) && "123".includes(e.key)) { e.preventDefault(); next((["hard", "good", "easy"] as const)["123".indexOf(e.key)]); }
      else if (!revealed && (e.key === "0" || e.key === "?")) { e.preventDefault(); dontKnow(); }
      else if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        if (revealed) next("good");
        else if (pick) submit(pick);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, revealed, cur, pick, toggle, next, submit, dontKnow]);

  if (phase === "setup") return <Setup s={s} cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} queueN={queueN} dueN={dueN} onStart={start} />;

  const right = hist.filter((d) => d.ok).length;
  if (phase === "done") {
    const wrong = hist.filter((d, i) => !d.ok && hist.findIndex((e) => !e.ok && e.it.key === d.it.key) === i);
    const byTopic = new Map<string, { n: number; ok: number }>();
    for (const d of hist) { const t = byTopic.get(d.it.topic) || { n: 0, ok: 0 }; t.n++; if (d.ok) t.ok++; byTopic.set(d.it.topic, t); }
    return (
      <div className="drill">
        <div className="drill-done">
          <h2>{hist.length ? `${hist.length}문제 중 ${right}개 정답` : cfg.mode === "review" ? "지금 복습할 문제가 없어요" : "낼 문제가 없어요"}</h2>
          {hist.length > 0 && <p className="muted">정답률 <b className="num">{Math.round((right / hist.length) * 100)}%</b> · 틀린 문제는 자동 오답 노트에 들어가 망각 곡선에 맞춰(10분 → 1일 → 며칠 …) 다시 나옵니다.{rv.next ? ` 다음 복습: ${fmtGap(rv.next - Date.now())} 뒤.` : ""}</p>}
          <div className="drill-topics">
            {[...byTopic].sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n).map(([id, t]) => (
              <div key={id} className="dt-row">
                <span>{TOPIC_BY_ID[id]?.name || id}</span>
                <span className={`num ${t.ok < t.n ? "no" : "ok"}`}>{t.ok}/{t.n}</span>
              </div>
            ))}
          </div>
          <div className="drill-actions">
            {wrong.length > 0 && <button className="btn primary lg" onClick={() => start(cfg, wrong.map((d) => ({ ...d.it, review: true })))}><RotateCcw size={18} /> 틀린 {wrong.length}문제 바로 다시</button>}
            <button className="btn lg" onClick={() => start(cfg)}><Shuffle size={18} /> 같은 설정으로 한 번 더</button>
            <button className="btn ghost lg" onClick={() => setPhase("setup")}>약점 리포트로</button>
          </div>
          {wrong.length > 0 && (
            <div className="drill-wrong">
              <h3>틀린 문제</h3>
              {wrong.map((d, i) => (
                <details key={i} className="dw">
                  <summary><X size={15} /> <span><Inline text={d.it.q.replace(/\n/g, " ")} /></span></summary>
                  {d.it.x && <pre className="qcode">{d.it.x}</pre>}
                  <p>정답 <b>{[...correctPick(d.it)].map((l) => `${l}. ${d.it.opts.find((o) => o.l === l)?.text}`).join(" / ")}</b></p>
                  <p className="muted small">내 답 {d.pick ? [...d.pick].join(", ") : "모르겠음"} — {d.it.opts.filter((o) => d.pick.includes(o.l) && !o.ok).map((o) => o.why).join(" ")}</p>
                  <p className="small"><Lightbulb size={13} /> <Inline text={d.it.p} /></p>
                </details>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!cur) return null;
  const ok = revealed && isCorrect(cur, pick);
  const topic = TOPIC_BY_ID[cur.topic];
  const tstat = s.drill[cur.topic];
  return (
    <div className="drill">
      <div className="drill-top">
        <button className="btn ghost" onClick={() => setPhase(hist.length ? "done" : "setup")}>그만하기</button>
        <span className="num">{hist.length + (revealed ? 0 : 1)}{total ? ` / ${total}` : ""}</span>
        <span className="drill-score num"><Check size={15} /> {right} <X size={15} /> {hist.length - right}</span>
      </div>
      {total > 0 && <div className="bar sm"><span style={{ width: `${(hist.length / total) * 100}%` }} /></div>}

      <article className="qcard drill-card">
        <div className="qmeta">
          <span>{topic?.name}</span>
          {topic?.calc && <span className="pill">계산</span>}
          {cur.review && <span className="pill pill-review"><Repeat size={12} /> 복습</span>}
          {cur.variant && <span className="pill pill-variant"><Shuffle size={12} /> 유사 문제</span>}
          {cur.all ? <span className="pill">모두 고르기</span> : cur.k > 1 && <span className="pill">{cur.k}개 고르기</span>}
          <span className="muted small dt-m">숙련도 {Math.round(masteryOf(tstat) * 100)}%</span>
        </div>
        <div className="qtext"><Md src={cur.q} /></div>
        {cur.x && <pre className="qcode">{cur.x.trimEnd()}</pre>}
        <div className="opts">
          {cur.opts.map((o, i) => {
            const mine = pick.includes(o.l);
            let cls = "opt";
            if (!revealed && mine) cls += " picked";
            if (revealed) cls += o.ok ? " right" : mine ? " wrong" : " dim";
            return (
              <button key={o.l} type="button" className={cls} onClick={() => toggle(o.l)} disabled={revealed}>
                <span className="bubble">{cur.qid ? o.l : i + 1}</span>
                <span className="otext">
                  <span><Inline text={o.text} /></span>
                  {revealed && (o.ok || mine) && <span className="owhy">{o.ok && <b className="tag ok">정답{mine ? " · 내 선택" : ""}</b>}{!o.ok && <b className="tag no">내 선택</b>}<Inline text={o.why} /></span>}
                  {revealed && !o.ok && !mine && <span className="owhy dimwhy"><Inline text={o.why} /></span>}
                </span>
                {revealed && o.ok && <Check className="omark ok" size={18} />}
                {revealed && !o.ok && mine && <X className="omark no" size={18} />}
              </button>
            );
          })}
        </div>
        {!revealed && (
          <div className="drill-confirm">
            {(cur.k > 1 || cur.all) && <button className="btn primary" disabled={!pick} onClick={() => submit(pick)}>확인 <kbd>Enter</kbd></button>}
            <button className="btn ghost drill-dk" onClick={dontKnow}><HelpCircle size={16} /> 모르겠음 <kbd>0</kbd></button>
          </div>
        )}
        {revealed && (
          <section className="lecture">
            <div className={`verdict ${ok ? "ok" : pick ? "no" : "skip"}`}>{ok ? "정답!" : pick ? "오답" : "모르겠음 — 정답과 해설을 확인해 보세요"}<span className="num"> · 정답 {[...correctPick(cur)].map((l) => (cur.qid ? l : String(cur.opts.findIndex((o) => o.l === l) + 1))).join(", ")}</span></div>
            <div className="lec-row key"><Lightbulb size={17} /><div><h4>핵심</h4><p><Inline text={cur.p} /></p></div></div>
            {!ok && (
              <p className="drill-reinforce">
                <Repeat size={14} /> 오답 노트에 넣었어요 — <b>10분 뒤</b> 다시 나오고, 맞히면 1일 → 며칠 → 몇 주로 간격이 벌어집니다(Anki 식).
                {cur.key.startsWith("gen:") && " 숫자만 바꾼 유사 문제도 10분 뒤에 나옵니다."}
              </p>
            )}
            {ok && tstat && isWeak(tstat) && <p className="drill-reinforce muted"><Flame size={14} /> 아직 약점 주제예요(숙련도 {Math.round(tstat.m * 100)}%). 이 주제가 더 자주 나옵니다.</p>}
            {cur.qid && <Link className="lec-link" to={`/q/${cur.qid}`}>이 문제 자세히 보기 →</Link>}
            <FollowUp refKey={cur.qid ? `q:${cur.qid}` : `drill:${cur.key}`} title={`N제 · ${topic?.name || ""} · ${cur.q.replace(/[*`]/g, "").slice(0, 60)}`} context={drillContext(cur, pick, topic?.name)} />
          </section>
        )}
      </article>
      {revealed && !ok && <button className="btn primary lg wide drill-next" onClick={() => next()} autoFocus>다음 <ArrowRight size={18} /> <kbd>Enter</kbd></button>}
      {revealed && ok && (
        <div className="drill-grades drill-next">
          {(["hard", "good", "easy"] as const).map((g, i) => {
            const gap = gradePreview(cur, g);
            return (
              <button key={g} className={`btn lg ${g === "good" ? "primary" : ""}`} onClick={() => next(g)} autoFocus={g === "good"}>
                <span>{GRADE_LABEL[g]} <kbd>{g === "good" ? "Enter" : i + 1}</kbd></span>
                <span className="small dg-gap">{gap === null ? (cur.review || cur.variant ? "복습 끝" : "복습 안 함") : `${fmtGap(gap)} 뒤 복습`}</span>
              </button>
            );
          })}
        </div>
      )}
      <p className="muted small drill-keys">{revealed && ok ? "맞혔다면 얼마나 쉬웠는지 골라 주세요: 1 어려움 · Enter 보통 · 3 쉬움 — 다음 복습 간격이 달라집니다" : `키보드: 1~${cur.opts.length} 고르기 · 0 모르겠음 · Enter 확인/다음`}</p>
    </div>
  );
}

type SetupProps = {
  s: ReturnType<typeof useProgress>;
  cfg: Cfg; setCfg: (c: Cfg) => void;
  count: number; setCount: (n: number) => void;
  queueN: number; dueN: number;
  onStart: (c: Cfg) => void;
};

function Setup({ s, cfg, setCfg, count, setCount, queueN, dueN, onStart }: SetupProps) {
  const solved = counter();
  const rv = reviewStats(s);
  const stats = TOPICS.map((t) => s.drill[t.id]);
  const n = stats.reduce((a, t) => a + (t?.n || 0), 0);
  const ok = stats.reduce((a, t) => a + (t?.ok || 0), 0);
  const ranked = useMemo(() => {
    const seen = TOPICS.filter((t) => s.drill[t.id]).sort((a, b) => s.drill[a.id].m - s.drill[b.id].m);
    const unseen = TOPICS.filter((t) => !s.drill[t.id]);
    return { seen, unseen };
  }, [s.drill]);
  const weak = ranked.seen.filter((t) => isWeak(s.drill[t.id]));
  const picked = cfg.mode === "pick" ? cfg.topics || [] : [];
  const togglePick = (id: string) => {
    const cur = new Set(picked);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    setCfg(cur.size ? { mode: "pick", topics: [...cur] } : { mode: "auto" });
  };

  return (
    <div className="drill">
      <header className="drill-head">
        <p className="eyebrow">객관식 대비</p>
        <h1>N제 드릴</h1>
        <p className="muted">{GEN_TOPICS.length ? `빈출 계산(${GEN_TOPICS.slice(0, 8).map((t) => t.name).join(", ")}${GEN_TOPICS.length > 8 ? " …" : ""})은 매번 숫자가 바뀌어 무한히 나오고, 강의별 개념 객관식도 섞입니다.` : "강의별 개념 객관식이 약점 위주로 나옵니다."} 보기를 누르는 순간 채점되고, 틀린 주제는 더 자주·유사 문제로 다시 나옵니다.</p>
      </header>

      <section className="drill-stats">
        <div><span className="ov-k">푼 문제</span><b className="num">{solved}</b></div>
        <div><span className="ov-k">정답률</span><b className="num">{n ? Math.round((ok / n) * 100) : 0}%</b></div>
        <div><span className="ov-k">약점 주제</span><b className="num">{weak.length}</b></div>
        <div><span className="ov-k">복습</span><b className="num">{dueN}<span className="small muted"> / {queueN}</span></b>{dueN > 0 ? <span className="small due">지금 복습할 것 {dueN}</span> : rv.next ? <span className="small muted">다음 {fmtGap(rv.next - Date.now())} 뒤 · 오늘 {rv.today}</span> : null}</div>
      </section>

      <section>
        <h3 className="drill-h">모드</h3>
        <div className="drill-modes">
          {MODES.filter((m) => m.id !== "calc" || GEN_TOPICS.length > 0).map((m) => (
            <button key={m.id} className={`dmode ${cfg.mode === m.id ? "on" : ""}`} onClick={() => setCfg({ mode: m.id })} disabled={m.id === "review" && !dueN}>
              <m.icon size={18} />
              <b>{m.label}</b>
              <span className="muted small">{m.id === "review" ? (dueN ? `지금 ${dueN}문제` : rv.next ? `다음 ${fmtGap(rv.next - Date.now())} 뒤` : "비어 있음") : m.sub}</span>
            </button>
          ))}
        </div>
        {cfg.mode === "pick" && <p className="small drill-picknote"><Target size={14} /> 고른 주제 {picked.length}개만 냅니다. 아래 리포트에서 주제를 눌러 고르거나 빼세요.</p>}
        <h3 className="drill-h">문제 수</h3>
        <div className="chips">
          {COUNTS.map((k) => <button key={k} className={`chip ${count === k ? "on" : ""}`} onClick={() => setCount(k)}>{k ? `${k}문제` : "무한"}</button>)}
        </div>
        <button className="btn primary lg wide drill-start" onClick={() => onStart(cfg)} disabled={cfg.mode === "review" && !dueN}>
          시작하기 <ArrowRight size={18} />
        </button>
      </section>

      <section>
        <h3 className="drill-h">약점 리포트 <span className="muted small">주제를 누르면 그 주제만 골라 풀 수 있어요</span></h3>
        {ranked.seen.length === 0 && <p className="muted small">아직 푼 문제가 없어요. "추천"으로 20문제 풀면 주제별 숙련도가 채워집니다.</p>}
        <div className="dreport">
          {ranked.seen.map((t) => {
            const st = s.drill[t.id];
            const m = Math.round(st.m * 100);
            return (
              <button key={t.id} className={`dr-row ${picked.includes(t.id) ? "on" : ""}`} onClick={() => togglePick(t.id)}>
                <span className="dr-name">{t.name}{t.calc && <span className="pill">계산</span>}{isWeak(st) && <span className="pill pill-weak">약점</span>}</span>
                <span className="bar sm"><span style={{ width: `${m}%`, background: m < 50 ? "var(--wrong)" : m < 70 ? "var(--warn)" : "var(--correct)" }} /></span>
                <span className="num small dr-n">{m}% · {st.ok}/{st.n}</span>
              </button>
            );
          })}
        </div>
        {ranked.unseen.length > 0 && (
          <>
            <p className="muted small">아직 안 푼 주제</p>
            <div className="chips">
              {ranked.unseen.map((t) => <button key={t.id} className={`chip ${picked.includes(t.id) ? "on" : ""}`} onClick={() => togglePick(t.id)}>{t.name}</button>)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
