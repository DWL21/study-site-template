import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, Loader2, MessageCircleQuestion, Trash2 } from "lucide-react";
import { Md } from "../md";
import { apiBase, authHeader } from "../sync";
import type { QA } from "../components/FollowUp";
import UsageCard from "../components/UsageCard";

/** ref("q:8" | "lesson:arch:2") → 해당 화면 주소 */
const linkOf = (ref: string) => {
  const [kind, a, b] = ref.split(":");
  return kind === "lesson" ? `/u/${a}/lesson?slide=${b}` : kind === "q" ? `/q/${a}` : "/";
};

export default function QaLog() {
  const [items, setItems] = useState<QA[] | null>(null);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    fetch(`${apiBase}/qa`, { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: QA[] }) => setItems(d.items))
      .catch(() => setItems([]));
  }, []);

  const del = async (id: number) => {
    if (!confirm("이 질문과 답을 기록에서 지울까요?")) return;
    const r = await fetch(`${apiBase}/qa/${id}`, { method: "DELETE", headers: authHeader() });
    if (r.ok) setItems((xs) => xs?.filter((x) => x.id !== id) || null);
  };

  const f = filter.trim().toLowerCase();
  const shown = (items || []).filter((x) => !f || `${x.title} ${x.question} ${x.answer}`.toLowerCase().includes(f));

  return (
    <div className="qa-log">
      <Link to="/" className="back"><ChevronLeft size={16} /> 전체 과정</Link>
      <h1><MessageCircleQuestion size={26} /> 꼬리 질문 기록</h1>
      <p className="muted">문제 해설이나 강의에서 물어본 질문과 답이 모두 여기에 남습니다. 모든 기기에서 같은 기록을 봅니다.</p>
      <UsageCard />
      <input className="qa-search" type="search" placeholder="질문·답 검색" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {items === null && <p className="muted loading"><Loader2 size={16} className="spin" /> 불러오는 중…</p>}
      {items?.length === 0 && <p className="muted">아직 질문이 없어요. 해설 아래 ‘꼬리 질문하기’를 눌러 보세요.</p>}
      <ul className="qa-list">
        {shown.map((x) => (
          <li key={x.id} className={open === x.id ? "open" : ""}>
            <button type="button" className="qa-head" onClick={() => setOpen(open === x.id ? null : x.id)}>
              <span className="qa-title"><Link to={linkOf(x.ref)} onClick={(e) => e.stopPropagation()}>{x.title}</Link></span>
              <span className="qa-q">{x.question}</span>
              <span className="muted small num">{new Date(x.created_at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
            </button>
            {open === x.id && (
              <div className="qa-body">
                <Md src={x.answer} />
                <button type="button" className="lnk" onClick={() => void del(x.id)}><Trash2 size={13} /> 기록에서 지우기</button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
