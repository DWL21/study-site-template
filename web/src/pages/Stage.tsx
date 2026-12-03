import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Check, Lock, RotateCcw, Star, X } from "lucide-react";
import { Q_BY_ID, STAGES, qLabel, qTitle, stageName } from "../bank";
import { UNIT_BY_ID, UNITS } from "../data/lessons";
import { stageKey, stageOpen } from "../flow";
import { addXp, starsFor, update, useProgress } from "../progress";
import Solver, { type Result } from "../components/Solver";

const CHEERS = [
  "괜찮아요. 틀린 문제가 제일 좋은 선생님이에요. 해설을 한 번 더 보고 다시 도전!",
  "통과! 별을 더 모으려면 다시 풀어 보세요.",
  "아주 좋아요. 거의 다 왔어요!",
  "만점! 이 주제는 완전히 내 것이 됐네요.",
];

export default function Stage() {
  const { id = "", n = "0" } = useParams();
  const idx = Number(n);
  const u = UNIT_BY_ID[id];
  const s = useProgress();
  const nav = useNavigate();
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<{ r: Result[]; stars: number; prevStars: number } | null>(null);
  const ids = STAGES[id]?.[idx];
  if (!u || !ids) return <Navigate to="/" replace />;
  if (!stageOpen(s, id, idx) && !result) {
    return (
      <div className="center-msg">
        <Lock size={36} />
        <h2>아직 잠겨 있어요</h2>
        <p className="muted">{idx === 0 ? "강의를 먼저 들어 볼까요?" : `스테이지 ${idx}에서 60% 이상 맞히면 열립니다.`}</p>
        <Link className="btn primary" to={idx === 0 ? `/u/${id}/lesson` : `/u/${id}/s/${idx - 1}`}>{idx === 0 ? "강의 듣기" : `스테이지 ${idx} 풀기`}</Link>
      </div>
    );
  }

  const done = (r: Result[]) => {
    const score = r.filter((x) => x.ok).length;
    const stars = starsFor(score, r.length);
    const key = stageKey(id, idx);
    const prevStars = s.stages[key]?.stars || 0;
    update((st) => {
      const prev = st.stages[key];
      st.stages[key] = { best: Math.max(prev?.best || 0, score), total: r.length, stars: Math.max(prev?.stars || 0, stars) };
      if (stars > prevStars) addXp(st, (stars - prevStars) * 10);
    });
    setResult({ r, stars, prevStars });
    window.scrollTo({ top: 0 });
  };

  if (result) {
    const score = result.r.filter((x) => x.ok).length;
    const stages = STAGES[id];
    const hasNext = idx + 1 < stages.length;
    const passed = result.stars >= 1;
    const nextUnit = UNITS[UNITS.findIndex((x) => x.id === id) + 1];
    return (
      <div className="result">
        <p className="eyebrow">{u.no}강 {u.title} · {stageName(id, idx)}</p>
        <div className="big-stars">
          {[0, 1, 2].map((k) => <Star key={k} size={44} className={k < result.stars ? "on" : ""} />)}
        </div>
        <h1 className="num">{score} / {result.r.length}</h1>
        <p className="muted">{CHEERS[result.stars]}</p>
        {result.stars > result.prevStars && <p className="xp-gain">+{(result.stars - result.prevStars) * 10} XP 별 보너스</p>}

        <ul className="res-list">
          {result.r.map((x) => {
            const q = Q_BY_ID[x.id];
            return (
              <li key={x.id} className={x.ok ? "ok" : "no"}>
                {x.ok ? <Check size={16} /> : <X size={16} />}
                <span className="muted num">{qLabel(q)}</span>
                <span className="ell">{qTitle(q)}</span>
              </li>
            );
          })}
        </ul>

        <div className="row-btns">
          {passed && hasNext && <button className="btn primary lg" onClick={() => { setResult(null); nav(`/u/${id}/s/${idx + 1}`); }}>{stageName(id, idx + 1)}로</button>}
          {passed && !hasNext && nextUnit && <button className="btn primary lg" onClick={() => nav(`/u/${nextUnit.id}/lesson`)}>{nextUnit.no}강 {nextUnit.title} 시작</button>}
          {passed && !hasNext && !nextUnit && <button className="btn primary lg" onClick={() => nav("/exam")}>실전 모의고사 도전</button>}
          <button className={`btn lg ${passed ? "" : "primary"}`} onClick={() => { setResult(null); setRun(run + 1); }}><RotateCcw size={16} /> 다시 풀기</button>
          <Link className="btn lg" to={`/u/${id}`}>강의 목차</Link>
        </div>
      </div>
    );
  }

  return (
    <Solver
      key={`${id}-${idx}-${run}`}
      ids={ids}
      onDone={done}
      draftKey={`stage.${id}.${idx}`}
      title={<Link to={`/u/${id}`} className="back"><X size={16} /> {u.no}강 · {stageName(id, idx)}</Link>}
    />
  );
}
