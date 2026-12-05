import ModelPicker from "./ModelPicker";
import ElapsedTime from "./ElapsedTime";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Loader2, MessageCircleQuestion, RotateCcw, Send, X } from "lucide-react";
import { Md } from "../md";
import { apiBase, authHeader } from "../sync";
import { cancel, enqueue, retry, useAskQueue, type QA } from "../askQueue";

export type { QA };

/**
 * 꼬리 질문: 펼칠 때 그 문제(슬라이드)의 기록을 한 번 불러오고, 질문은 큐(askQueue)에 넣어 차례로 묻는다.
 * 답을 기다리는 동안에도 계속 질문을 쌓을 수 있고, 대기 중·생각하는 중인 질문은 취소할 수 있다.
 * 질문과 답은 Worker가 D1(<id>_qa)에 기록한다.
 */
type Props = { refKey: string; title: string; context: string; suggestions: readonly string[] };

export default function FollowUp({ refKey, title, context, suggestions }: Props) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<QA[] | null>(null);
  const [q, setQ] = useState("");
  const queue = useAskQueue();
  const endRef = useRef<HTMLDivElement>(null);

  const mine = queue.jobs.filter((j) => j.ref === refKey);
  const items = useMemo(() => {
    if (!loaded) return null;
    const seen = new Set(loaded.map((x) => x.id));
    return [...loaded, ...queue.done.filter((x) => x.ref === refKey && !seen.has(x.id))];
  }, [loaded, queue.done, refKey]);

  // 대기 중인 질문이 있으면 다시 왔을 때 펼쳐 둔다
  useEffect(() => { if (mine.length) setOpen(true); }, [mine.length]);

  useEffect(() => {
    if (!open || loaded) return;
    fetch(`${apiBase}/qa?ref=${encodeURIComponent(refKey)}`, { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: QA[] }) => setLoaded(d.items))
      .catch(() => setLoaded([]));
  }, [open, loaded, refKey]);

  useEffect(() => { if (mine.length || items?.length) endRef.current?.scrollIntoView({ block: "nearest" }); }, [mine.length, items?.length]);

  const ask = (text: string) => {
    const question = text.trim();
    if (!question) return;
    enqueue(refKey, title, context, question);
    setQ("");
  };

  if (!open) {
    return (
      <button type="button" className="fu-open" onClick={() => setOpen(true)}>
        <MessageCircleQuestion size={17} /> 꼬리 질문하기
      </button>
    );
  }

  const asked = new Set([...(items ?? []), ...mine].map(({ question }) => question.trim()));
  const recommended = items && !q.trim() ? suggestions.filter((question) => !asked.has(question)) : [];
  const waitingAhead = (id: number) => queue.jobs.findIndex((j) => j.id === id);

  return (
    <section className="fu" lang="ko">
      <h4><MessageCircleQuestion size={16} /> 꼬리 질문 <Link to="/qa" className="fu-log">질문 기록 · 사용량 →</Link></h4>
      <ModelPicker />
      {items === null && <p className="muted small loading"><Loader2 size={14} className="spin" /> 기록을 불러오는 중…</p>}
      {items?.map((it) => (
        <div key={it.id} className="fu-pair">
          <p className="fu-q">{it.question}</p>
          <div className="fu-a"><Md src={it.answer} /></div>
        </div>
      ))}
      {mine.map((j) => (
        <div key={`j${j.id}`} className="fu-pair">
          <p className={`fu-q${j.status === "waiting" ? " pending" : ""}`}>{j.question}</p>
          <div className={`fu-a fu-wait${j.status === "error" ? " err" : ""}`}>
            {j.status === "running" && <><Loader2 size={16} className="spin" /> <span>강사가 생각하는 중… <ElapsedTime startedAt={j.startedAt} /></span></>}
            {j.status === "waiting" && <><Clock size={16} /> 차례를 기다리는 중{waitingAhead(j.id) > 0 ? ` (앞에 ${waitingAhead(j.id)}개)` : ""}</>}
            {j.status === "error" && <>{j.error}</>}
            <span className="fu-acts">
              {j.status === "error" && (
                <button type="button" className="fu-act" onClick={() => retry(j.id)}><RotateCcw size={14} /> 다시</button>
              )}
              <button type="button" className="fu-act" onClick={() => cancel(j.id)}>
                <X size={14} /> {j.status === "error" ? "지우기" : "취소"}
              </button>
            </span>
          </div>
        </div>
      ))}
      <div ref={endRef} />
      {recommended.length > 0 && (
        <div className="fu-suggest" role="group" aria-label="추천 질문">
          <span className="muted small">추천 질문</span>
          <div className="chips">
            {recommended.map((question) => <button key={question} type="button" className="chip" onClick={() => ask(question)}>{question}</button>)}
          </div>
        </div>
      )}
      <form className="fu-form" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <textarea
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q); } }}
          placeholder={mine.length ? "답을 기다리는 동안 다음 질문을 쌓아 둘 수 있어요" : "궁금한 점을 물어보세요 (Enter 보내기, Shift+Enter 줄바꿈)"}
          rows={2}
        />
        <button className="btn primary" disabled={!q.trim()} aria-label="보내기"><Send size={16} /></button>
      </form>
    </section>
  );
}
