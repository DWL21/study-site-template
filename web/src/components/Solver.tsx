import { useEffect, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { isAnswered, isPickAll, isRight, PASS_SCORE, pickCount, Q_BY_ID, type Question } from "../bank";
import { gradeAnswer } from "../grade";
import { recordAnswer } from "../progress";
import QuestionCard, { type GradeState } from "./QuestionCard";
import { LS } from "../site";

export type Result = { id: string; pick: string; ok: boolean };

/*
 * 풀던 자리 임시 저장(이 기기 localStorage). draftKey 를 주면 몇 번째 문제·고른 보기(쓴 답안)·채점 결과·
 * 지금까지의 결과를 저장해 두고, 다른 페이지에 갔다 와도 그 자리에서 이어 푼다. 끝까지 풀면 지운다.
 */
type Draft = { ids: string[]; i: number; pick: string; revealed: boolean; results: Result[]; gs?: GradeState };
const DRAFT_PREFIX = `${LS}draft.`;
function loadDraft(key: string | undefined, ids: string[]): Draft | null {
  if (!key) return null;
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_PREFIX + key) || "null") as Draft | null;
    if (!d || d.ids.join() !== ids.join() || d.i >= ids.length || d.results.length > ids.length) return null;
    if (d.gs?.loading) d.gs = undefined; // 채점 중에 떠났으면 다시 누르게
    return d;
  } catch { return null; }
}
function saveDraft(key: string, d: Draft | null) {
  try {
    if (d) localStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(d));
    else localStorage.removeItem(DRAFT_PREFIX + key);
  } catch { /* noop */ }
}
export const clearDraft = (key: string) => saveDraft(key, null);

/** 서술형 채점 + 기록을 한 곳에서. 결과 ok 를 돌려준다. */
export function useWriteGrader(q: Question | undefined) {
  const [gs, setGs] = useState<GradeState | undefined>();
  const run = async (answer: string, force = false): Promise<boolean | null> => {
    if (!q || q.t !== "w") return null;
    setGs({ loading: true });
    try {
      const grade = await gradeAnswer(q, answer, { force });
      setGs({ grade });
      const ok = grade.score >= PASS_SCORE;
      recordAnswer(q.id, `${grade.score}/10`, ok);
      return ok;
    } catch (e) {
      setGs({ error: (e as Error).message || "채점에 실패했어요" });
      return null;
    }
  };
  return { gs, setGs, run };
}

/** 한 문제씩: 고르기(쓰기) → 정답 확인/채점(해설) → 다음. 모두 끝나면 onDone. */
export default function Solver({ ids, onDone, title, draftKey }: { ids: string[]; onDone: (r: Result[]) => void; title: React.ReactNode; draftKey?: string }) {
  const [draft] = useState(() => loadDraft(draftKey, ids));
  const [i, setI] = useState(draft?.i ?? 0);
  const [pick, setPick] = useState(draft?.pick ?? "");
  const [revealed, setRevealed] = useState(draft?.revealed ?? false);
  const [results, setResults] = useState<Result[]>(draft?.results ?? []);
  const [resumed, setResumed] = useState(() => !!draft && (draft.i > 0 || draft.revealed || !!draft.pick));
  const q = Q_BY_ID[ids[i]];
  const { gs, setGs, run } = useWriteGrader(q);
  useEffect(() => { if (draft?.gs) setGs(draft.gs); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!draftKey) return;
    const started = i > 0 || revealed || pick !== "" || results.length > 0;
    saveDraft(draftKey, started ? { ids, i, pick, revealed, results, gs } : null);
  }, [draftKey, ids, i, pick, revealed, results, gs]);

  const restart = () => {
    setI(0); setPick(""); setRevealed(false); setResults([]); setResumed(false); setGs(undefined);
    window.scrollTo({ top: 0 });
  };

  if (!q) return null;
  const last = i === ids.length - 1;

  const finishOne = (p: string, ok: boolean) => {
    setResults((r) => [...r.slice(0, i), { id: q.id, pick: p, ok }]);
    setRevealed(true);
  };

  const check = async (skip = false) => {
    const p = skip ? "" : pick;
    setPick(p);
    if (q.t === "mc" || skip) {
      const ok = !skip && q.t === "mc" && isRight(q, p);
      recordAnswer(q.id, p || "-", ok);
      finishOne(p, ok);
      return;
    }
    const ok = await run(p);
    if (ok !== null) finishOne(p, ok);
  };

  const regrade = async () => {
    const ok = await run(pick, true);
    if (ok !== null) finishOne(pick, ok);
  };

  const selfGrade = (ok: boolean) => {
    recordAnswer(q.id, ok ? "self-ok" : "self-no", ok);
    setGs({ self: ok });
    finishOne(pick, ok);
  };

  const next = () => {
    if (last) {
      if (draftKey) saveDraft(draftKey, null);
      return onDone(results);
    }
    setI(i + 1);
    setPick("");
    setRevealed(false);
    setGs(undefined);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="solver">
      <div className="solver-top">
        <div className="solver-title">{title}</div>
      </div>
      {resumed && (
        <p className="resume-note muted small">
          지난번 풀던 {(draft?.i ?? 0) + 1}번부터 이어서 풀어요.
          <button type="button" className="lnk" onClick={restart}><RotateCcw size={13} /> 처음부터</button>
        </p>
      )}
      <div className="seg-bar" aria-hidden>
        {ids.map((id, k) => {
          const r = results[k];
          return <span key={id} className={r ? (r.ok ? "ok" : "no") : k === i ? "cur" : ""} />;
        })}
      </div>

      <QuestionCard
        key={q.id}
        q={q}
        pick={pick}
        onPick={setPick}
        revealed={revealed}
        index={`${i + 1}/${ids.length}`}
        gs={gs}
        onSubmitAnswer={q.t === "w" ? () => check() : undefined}
        onRegrade={q.t === "w" ? regrade : undefined}
        onSelfGrade={q.t === "w" && !revealed ? selfGrade : undefined}
      />

      <div className="solver-act">
        {!revealed ? (
          <>
            <button className="btn ghost" disabled={gs?.loading} onClick={() => check(true)}>모르겠어요 · 해설 보기</button>
            {q.t === "mc" && <span className="muted small num">{isPickAll(q) ? `${pick.length}개 선택` : `${pick.length}/${pickCount(q)} 선택`}</span>}
            <button className="btn primary lg" disabled={!isAnswered(q, pick) || gs?.loading} onClick={() => check()}>
              {q.t === "mc" ? "정답 확인" : gs?.loading ? "채점 중…" : "제출하기"}
            </button>
          </>
        ) : (
          <button className="btn primary lg wide" disabled={gs?.loading} onClick={next}>
            {last ? "결과 보기" : "다음 문제"} <ArrowRight size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
