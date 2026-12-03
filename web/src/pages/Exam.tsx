import ElapsedTime from "../components/ElapsedTime";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, Flag, Loader2, Timer } from "lucide-react";
import { CAT, isAnswered, isRight, PASS_SCORE, Q_BY_ID, QUESTIONS, type Question } from "../bank";
import { gradeAnswer, type Grade } from "../grade";
import { addXp, recordAnswer, update, useProgress } from "../progress";
import QuestionCard from "../components/QuestionCard";
import { SITE } from "../site";
import { content } from "../content";

/* 객관식 + 서술형을 섞어 낸다. 서술형은 제출 후 GPT 가 채점한다. */
const PRESETS = SITE.examPresets;
const PASS = 0.6;

type G = Grade | { error: string };
type Session = { ids: string[]; picks: Record<string, string>; end: number; mins: number; flags: Record<string, boolean> };

/** 한 종류(객관식/주관식)에서 강의 비율대로 n 개 뽑는다 */
function pickOf(kind: Question["t"], n: number) {
  const pool = QUESTIONS.filter((q) => q.t === kind);
  const by: Record<string, string[]> = {};
  pool.forEach((q) => (by[q.c] ||= []).push(q.id));
  Object.values(by).forEach((a) => a.sort(() => Math.random() - 0.5));
  const out: string[] = [];
  Object.values(by).forEach((ids) => out.push(...ids.slice(0, Math.round((ids.length / pool.length) * n))));
  const rest = pool.map((q) => q.id).filter((id) => !out.includes(id)).sort(() => Math.random() - 0.5);
  while (out.length < n && rest.length) out.push(rest.pop()!);
  return out.sort(() => Math.random() - 0.5).slice(0, n);
}

/** 실제 시험지처럼 객관식 먼저, 주관식은 끝에 */
const pickQuestions = (mc: number, w: number) => [...pickOf("mc", mc), ...pickOf("w", w)];

const fmt = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

const okOf = (q: Question, pick: string, g?: G) =>
  q.t === "mc" ? isRight(q, pick) : !!g && "score" in g && g.score >= PASS_SCORE;

export default function Exam() {
  const st = useProgress();
  const [ses, setSes] = useState<Session | null>(null);
  const [i, setI] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [phase, setPhase] = useState<"solve" | "grading" | "done">("solve");
  const [grades, setGrades] = useState<Record<string, G>>({});
  const [review, setReview] = useState<string | null>(null);

  useEffect(() => {
    if (!ses || phase !== "solve") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ses, phase]);

  const left = ses ? ses.end - now : 0;
  useEffect(() => {
    if (ses && phase === "solve" && left <= 0) submit();
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps

  const score = ses ? ses.ids.filter((id) => okOf(Q_BY_ID[id], ses.picks[id] || "", grades[id])).length : 0;

  async function submit() {
    if (!ses || phase !== "solve") return;
    setPhase("grading");
    window.scrollTo({ top: 0 });
    const ws = ses.ids.map((id) => Q_BY_ID[id]).filter((q) => q.t === "w");
    const got: Record<string, G> = {};
    await Promise.all(ws.map(async (q) => {
      if (q.t !== "w") return;
      const p = ses.picks[q.id] || "";
      try { got[q.id] = await gradeAnswer(q, p); } catch (e) { got[q.id] = { error: (e as Error).message }; }
      setGrades((g) => ({ ...g, [q.id]: got[q.id] }));
    }));
    let sc = 0;
    ses.ids.forEach((id) => {
      const q = Q_BY_ID[id], p = ses.picks[id] || "", g = got[id];
      if (q.t === "w" && g && "error" in g) return; // 채점 실패는 기록하지 않는다
      const ok = okOf(q, p, g);
      if (ok) sc++;
      recordAnswer(id, q.t === "mc" ? p || "-" : g && "score" in g ? `${g.score}/10` : "-", ok, { xp: false });
    });
    update((s) => {
      s.exams.push({ at: Date.now(), total: ses.ids.length, score: sc, mins: ses.mins });
      addXp(s, sc * 2 + (sc / ses.ids.length >= PASS ? 50 : 0));
    });
    setPhase("done");
  }

  async function regrade(id: string) {
    const q = Q_BY_ID[id];
    if (!ses || q.t !== "w") return;
    setGrades((g) => ({ ...g, [id]: { error: "" } }));
    try {
      const g = await gradeAnswer(q, ses.picks[id] || "", { force: true });
      setGrades((x) => ({ ...x, [id]: g }));
      recordAnswer(id, `${g.score}/10`, g.score >= PASS_SCORE, { xp: false });
    } catch (e) {
      setGrades((x) => ({ ...x, [id]: { error: (e as Error).message } }));
    }
  }

  if (!ses) {
    return (
      <div className="exam-setup">
        <Link to="/" className="back"><ChevronLeft size={16} /> 전체 과정</Link>
        <h1><Timer size={26} /> 실전 모의고사</h1>
        <p className="muted">{(content().examNote || SITE.examNote) ? <>{content().examNote || SITE.examNote} </> : null}모의고사는 객관식을 먼저, 주관식을 끝에 냅니다. 객관식은 제출 즉시, 주관식은 AI 가 10점 만점으로 채점합니다({PASS_SCORE}점 이상 정답).</p>
        <div className="presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              className="preset"
              onClick={() => {
                setSes({ ids: pickQuestions(p.mc, p.w), picks: {}, end: Date.now() + p.mins * 60000, mins: p.mins, flags: {} });
                setI(0); setPhase("solve"); setGrades({}); setReview(null); setNow(Date.now());
              }}
            >
              <b>{p.label}</b>
              <span className="muted">{p.desc}</span>
            </button>
          ))}
        </div>
        {st.exams.length > 0 && (
          <>
            <h3 className="sub-h">지난 기록</h3>
            <ul className="exam-log">
              {[...st.exams].reverse().slice(0, 8).map((e) => (
                <li key={e.at}>
                  <span className="muted num">{new Date(e.at).toLocaleDateString("ko-KR")}</span>
                  <b className="num">{e.score}/{e.total}</b>
                  <span className={e.score / e.total >= PASS ? "pass" : "fail"}>{Math.round((e.score / e.total) * 100)}% {e.score / e.total >= PASS ? "합격권" : "조금 더"}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  if (phase === "grading") {
    const ws = ses.ids.filter((id) => Q_BY_ID[id].t === "w");
    const doneN = ws.filter((id) => grades[id]).length;
    return (
      <div className="center-msg">
        <Loader2 size={36} className="spin" />
        <h2>채점하는 중</h2>
        <p className="muted">서술형 {ws.length}문제를 AI가 채점하고 있어요. <b className="num">{doneN}/{ws.length}</b> <ElapsedTime /></p>
        <span className="bar" style={{ width: 240 }}><span style={{ width: `${ws.length ? (doneN / ws.length) * 100 : 100}%` }} /></span>
      </div>
    );
  }

  if (phase === "done") {
    const pct = score / ses.ids.length;
    const byCat: Record<string, [number, number]> = {};
    ses.ids.forEach((id) => {
      const q = Q_BY_ID[id];
      const r = (byCat[q.c] ||= [0, 0]);
      r[1]++;
      if (okOf(q, ses.picks[id] || "", grades[id])) r[0]++;
    });
    const failed = ses.ids.filter((id) => { const g = grades[id]; return g && "error" in g; });
    if (review) {
      const q = Q_BY_ID[review];
      const k = ses.ids.indexOf(review);
      const g = grades[review];
      return (
        <div className="solver">
          <div className="solver-top">
            <button className="back lnk" onClick={() => setReview(null)}><ChevronLeft size={16} /> 결과로</button>
          </div>
          <QuestionCard
            key={q.id}
            q={q}
            pick={ses.picks[q.id] || ""}
            onPick={() => {}}
            revealed
            index={`${k + 1}/${ses.ids.length}`}
            gs={q.t === "w" ? (g && "score" in g ? { grade: g } : { error: g && "error" in g ? g.error || undefined : undefined, loading: !!g && "error" in g && g.error === "" }) : undefined}
            onRegrade={q.t === "w" ? () => regrade(q.id) : undefined}
          />
          <div className="solver-act">
            <button className="btn" disabled={k === 0} onClick={() => setReview(ses.ids[k - 1])}><ChevronLeft size={16} /> 이전</button>
            <button className="btn primary" disabled={k === ses.ids.length - 1} onClick={() => setReview(ses.ids[k + 1])}>다음 <ChevronRight size={16} /></button>
          </div>
        </div>
      );
    }
    return (
      <div className="result">
        <p className="eyebrow">실전 모의고사 결과</p>
        <h1 className="num">{score} / {ses.ids.length} <small>({Math.round(pct * 100)}%)</small></h1>
        <p className={pct >= PASS ? "pass big" : "fail big"}>{pct >= PASS ? "합격권입니다! 🎉" : "합격선(60%)까지 조금 더!"}</p>
        {failed.length > 0 && <p className="muted small">서술형 {failed.length}문제는 채점에 실패했어요. 문항을 눌러 다시 채점할 수 있어요.</p>}
        <div className="cat-table">
          {Object.entries(byCat).map(([c, [a, b]]) => (
            <div key={c} className="cat-row">
              <span>{CAT[c]}</span>
              <span className="bar sm"><span style={{ width: `${(a / b) * 100}%` }} /></span>
              <span className="num muted">{a}/{b}</span>
            </div>
          ))}
        </div>
        <h3 className="sub-h">문항별 해설</h3>
        <div className="grid-nums">
          {ses.ids.map((id, k) => {
            const q = Q_BY_ID[id], g = grades[id];
            const ok = okOf(q, ses.picks[id] || "", g);
            const cls = g && "error" in g ? "flag" : ok ? "ok" : "no";
            return <button key={id} className={`gnum ${cls}`} title={q.t === "w" ? "서술형" : "객관식"} onClick={() => setReview(id)}>{k + 1}{q.t === "w" ? "ˢ" : ""}</button>;
          })}
        </div>
        <div className="row-btns">
          <button className="btn primary lg" onClick={() => setSes(null)}>새 모의고사</button>
          <Link className="btn lg" to="/review">오답 노트로</Link>
        </div>
      </div>
    );
  }

  const q = Q_BY_ID[ses.ids[i]];
  const answered = ses.ids.filter((id) => isAnswered(Q_BY_ID[id], ses.picks[id] || "")).length;
  return (
    <div className="solver exam">
      <div className="solver-top">
        <span className={`timer num ${left < 5 * 60000 ? "low" : ""}`}><Timer size={16} /> {fmt(left)}</span>
        <span className="muted small num">{answered}/{ses.ids.length} 답함</span>
      </div>
      <QuestionCard
        key={q.id}
        q={q}
        pick={ses.picks[q.id] || ""}
        onPick={(p) => setSes({ ...ses, picks: { ...ses.picks, [q.id]: p } })}
        revealed={false}
        index={`${i + 1}/${ses.ids.length}`}
      />
      <div className="solver-act">
        <button className="btn" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft size={16} /> 이전</button>
        <button
          className={`btn ghost ${ses.flags[q.id] ? "flagged" : ""}`}
          onClick={() => setSes({ ...ses, flags: { ...ses.flags, [q.id]: !ses.flags[q.id] } })}
        >
          <Flag size={15} /> 나중에 보기
        </button>
        {i < ses.ids.length - 1 ? (
          <button className="btn primary" onClick={() => { setI(i + 1); window.scrollTo({ top: 0 }); }}>다음 <ChevronRight size={16} /></button>
        ) : (
          <button className="btn primary" onClick={() => { if (confirm(`제출할까요? (${answered}/${ses.ids.length} 답함)`)) submit(); }}>제출하기</button>
        )}
      </div>
      <div className="grid-nums">
        {ses.ids.map((id, k) => {
          const done = isAnswered(Q_BY_ID[id], ses.picks[id] || "");
          return (
            <button key={id} className={`gnum ${done ? "done" : ""} ${k === i ? "cur" : ""} ${ses.flags[id] ? "flag" : ""}`} onClick={() => setI(k)}>{k + 1}</button>
          );
        })}
      </div>
      <button className="lnk submit-early" onClick={() => { if (confirm(`지금 제출할까요? (${answered}/${ses.ids.length} 답함)`)) submit(); }}>지금 제출하기</button>
    </div>
  );
}
