import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { isAnswered, isRight, Q_BY_ID } from "../bank";
import { recordAnswer, useProgress } from "../progress";
import QuestionCard from "../components/QuestionCard";
import { useWriteGrader } from "../components/Solver";

/** 문제 하나만 따로 보는 화면 (꼬리 질문 기록에서 들어옴). 객관식은 지난 풀이가 있으면 해설부터 보여 준다. */
export default function QuestionPage() {
  const { qid = "" } = useParams();
  const q = Q_BY_ID[qid];
  const s = useProgress();
  const prev = s.answers[qid];
  const isMc = q?.t === "mc";
  const [pick, setPick] = useState(isMc && prev && prev.last !== "-" ? prev.last : "");
  const [revealed, setRevealed] = useState(isMc && !!prev);
  const { gs, setGs, run } = useWriteGrader(q);
  if (!q) return <Navigate to="/qa" replace />;

  const check = async () => {
    if (q.t === "mc") { recordAnswer(q.id, pick, isRight(q, pick)); setRevealed(true); return; }
    if ((await run(pick)) !== null) setRevealed(true);
  };

  return (
    <div className="solver">
      <div className="solver-top">
        <Link to="/qa" className="back"><ChevronLeft size={16} /> 꼬리 질문 기록</Link>
      </div>
      <QuestionCard
        q={q}
        pick={pick}
        onPick={setPick}
        revealed={revealed}
        gs={gs}
        onSubmitAnswer={q.t === "w" ? check : undefined}
        onRegrade={q.t === "w" ? () => run(pick, true) : undefined}
        onSelfGrade={q.t === "w" && !revealed ? (ok) => { recordAnswer(q.id, ok ? "self-ok" : "self-no", ok); setGs({ self: ok }); setRevealed(true); } : undefined}
      />
      <div className="solver-act">
        {revealed ? (
          <button className="btn" onClick={() => { setPick(""); setRevealed(false); setGs(undefined); }}>다시 풀기</button>
        ) : (
          <button className="btn primary lg" disabled={!isAnswered(q, pick) || gs?.loading} onClick={check}>{q.t === "mc" ? "정답 확인" : "제출하기"}</button>
        )}
      </div>
    </div>
  );
}
