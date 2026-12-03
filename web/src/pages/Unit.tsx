import { Link, Navigate, useParams } from "react-router-dom";
import { ChevronLeft, GraduationCap, Lock, NotebookText, Star, Swords } from "lucide-react";
import { STAGES, stageName } from "../bank";
import { UNIT_BY_ID } from "../data/lessons";
import { stageKey, stageOpen } from "../flow";
import { useProgress } from "../progress";

export default function Unit() {
  const { id = "" } = useParams();
  const u = UNIT_BY_ID[id];
  const s = useProgress();
  if (!u) return <Navigate to="/" replace />;
  const stages = STAGES[id] || [];
  const lesson = s.lessons[id];

  return (
    <div className="unit-page">
      <Link to="/" className="back"><ChevronLeft size={16} /> 전체 과정</Link>
      <p className="eyebrow">{u.no === 0 ? "오리엔테이션" : `${u.no}강`}</p>
      <h1>{u.title}</h1>
      <p className="hook">“{u.hook}”</p>

      <ol className="steps">
        <li>
          <Link to={`/u/${id}/lesson`} className={`step ${lesson?.done ? "done" : "todo"}`}>
            <GraduationCap size={22} />
            <span>
              <b>강의</b>
              <span className="muted">
                {u.slides.length}장 · {lesson?.done ? "완료" : lesson?.slide ? `${lesson.slide + 1}장까지 들음` : "약 10분"}
              </span>
            </span>
          </Link>
        </li>
        {id !== "tip" && (
          <li>
            <Link to={`/u/${id}/notes`} className="step">
              <NotebookText size={22} />
              <span><b>핵심 노트</b><span className="muted">한 장 요약 · 복습용</span></span>
            </Link>
          </li>
        )}
        {stages.map((ids, i) => {
          const open = stageOpen(s, id, i);
          const rec = s.stages[stageKey(id, i)];
          const body = (
            <>
              {open ? <Swords size={22} /> : <Lock size={22} />}
              <span>
                <b>{stageName(id, i)}</b>
                <span className="muted">
                  {ids.length}문제
                  {rec ? ` · 최고 ${rec.best}/${rec.total}` : open ? "" : i === 0 ? " · 강의를 마치면 열려요" : " · 앞 스테이지 60% 이상"}
                </span>
              </span>
              <span className="stars3" aria-label={`별 ${rec?.stars || 0}개`}>
                {[0, 1, 2].map((k) => <Star key={k} size={16} className={k < (rec?.stars || 0) ? "on" : ""} />)}
              </span>
            </>
          );
          return (
            <li key={i}>
              {open ? (
                <Link to={`/u/${id}/s/${i}`} className={`step ${rec?.stars ? "done" : "todo"}`}>{body}</Link>
              ) : (
                <div className="step locked">{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
