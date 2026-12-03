import { Link, Navigate, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { NOTES, STAGES, stageName } from "../bank";
import { Md } from "../md";
import { UNIT_BY_ID } from "../data/lessons";
import { stageOpen } from "../flow";
import { useProgress } from "../progress";

export default function Notes() {
  const { id = "" } = useParams();
  const u = UNIT_BY_ID[id];
  const s = useProgress();
  if (!u || !NOTES[id]) return <Navigate to="/" replace />;
  const stages = STAGES[id] || [];
  const firstOpen = stages.findIndex((_, i) => stageOpen(s, id, i) && !(s.stages[`${id}-${i}`]?.stars));

  return (
    <div className="notes-page">
      <Link to={`/u/${id}`} className="back"><ChevronLeft size={16} /> {u.no}강 {u.title}</Link>
      <p className="eyebrow">핵심 노트</p>
      <h1>{u.no}강 {u.title}</h1>
      <article className="note"><Md src={NOTES[id]} /></article>
      <div className="row-btns">
        {firstOpen >= 0 && <Link className="btn primary" to={`/u/${id}/s/${firstOpen}`}>{stageName(id, firstOpen)} 풀기</Link>}
        <Link className="btn" to={`/u/${id}/lesson`}>강의 다시 듣기</Link>
      </div>
    </div>
  );
}
