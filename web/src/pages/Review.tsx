import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookMarked, PartyPopper, X } from "lucide-react";
import { CAT, Q_BY_ID } from "../bank";
import { getState, useProgress } from "../progress";
import Solver, { type Result } from "../components/Solver";

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

export default function Review() {
  const s = useProgress();
  const [run, setRun] = useState<string[] | null>(null);
  const [last, setLast] = useState<Result[] | null>(null);
  const ids = Object.keys(s.wrong).filter((id) => Q_BY_ID[id]);
  const byCat = useMemo(() => {
    const m: Record<string, number> = {};
    ids.forEach((id) => { const c = Q_BY_ID[id].c; m[c] = (m[c] || 0) + 1; });
    return m;
  }, [ids]);

  if (run) {
    return (
      <Solver
        ids={run}
        onDone={(r) => { setLast(r); setRun(null); }}
        title={<button className="back lnk" onClick={() => setRun(null)}><X size={16} /> 오답 노트</button>}
      />
    );
  }

  const start = (filter?: string) => {
    const pool = Object.keys(getState().wrong).filter((id) => Q_BY_ID[id] && (!filter || Q_BY_ID[id].c === filter));
    setLast(null);
    setRun(shuffle(pool).slice(0, 10));
  };

  return (
    <div className="review">
      <Link to="/" className="back">← 전체 과정</Link>
      <h1><BookMarked size={26} /> 오답 노트</h1>
      <p className="muted">틀린 문제가 자동으로 모입니다. 이후 <b>두 번 연속</b> 맞히면 노트에서 졸업해요. 한 번에 최대 10문제씩 섞어서 냅니다.</p>
      {last && (
        <p className="xp-gain">방금 {last.length}문제 중 {last.filter((x) => x.ok).length}문제 정답!</p>
      )}
      {ids.length === 0 ? (
        <div className="center-msg">
          <PartyPopper size={36} />
          <h2>오답 노트가 비어 있어요</h2>
          <p className="muted">스테이지에서 틀린 문제가 여기에 쌓입니다.</p>
          <Link className="btn primary" to="/">학습 이어 가기</Link>
        </div>
      ) : (
        <>
          <button className="btn primary lg" onClick={() => start()}>오답 {Math.min(ids.length, 10)}문제 풀기 (전체 {ids.length})</button>
          <h3 className="sub-h">주제별로 풀기</h3>
          <div className="chips">
            {Object.entries(byCat).map(([c, n]) => (
              <button key={c} className="chip" onClick={() => start(c)}>{CAT[c]} <b className="num">{n}</b></button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
