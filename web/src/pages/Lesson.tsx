import { useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Lightbulb, PartyPopper, TriangleAlert, X } from "lucide-react";
import { STAGES, stageName } from "../bank";
import { UNIT_BY_ID, UNITS, type Check } from "../data/lessons";
import { Inline, Md } from "../md";
import { addXp, update, useProgress } from "../progress";
import FollowUp from "../components/FollowUp";

function OX({ c, answered, onAnswer }: { c: Check; answered: boolean | undefined; onAnswer: (v: boolean) => void }) {
  const picked = answered;
  const done = picked !== undefined;
  const right = done && picked === c.answer;
  return (
    <div className="ox">
      <div className="ox-h">
        <span className="ox-tag">OX 체크</span>
      </div>
      <p className="ox-q"><Inline text={c.q} /></p>
      <div className="ox-btns">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            disabled={done}
            className={`ox-b ${done && v === c.answer ? "right" : ""} ${done && picked === v && v !== c.answer ? "wrong" : ""}`}
            onClick={() => onAnswer(v)}
          >
            {v ? "O" : "X"}
          </button>
        ))}
      </div>
      {done && (
        <p className={`ox-why ${right ? "ok" : "no"}`}>
          <b>{right ? "맞았어요! " : `정답은 ${c.answer ? "O" : "X"}. `}</b>
          <Inline text={c.why} />
        </p>
      )}
    </div>
  );
}

export default function Lesson() {
  const { id = "" } = useParams();
  const u = UNIT_BY_ID[id];
  const nav = useNavigate();
  const s = useProgress();
  const rec = s.lessons[id];
  const [params] = useSearchParams();
  const [i, setI] = useState(() => {
    const want = params.get("slide");
    const start = want !== null ? Number(want) || 0 : rec?.done ? 0 : rec?.slide || 0;
    return Math.max(0, Math.min(start, (u?.slides.length || 1) - 1));
  });
  const [finished, setFinished] = useState(false);
  if (!u) return <Navigate to="/" replace />;

  const slide = u.slides[i];
  const last = i === u.slides.length - 1;
  const checkAnswered = rec?.checks?.[i];
  const needCheck = !!slide.check && checkAnswered === undefined;

  const go = (n: number) => {
    setI(n);
    update((st) => {
      const l = (st.lessons[id] ||= { slide: 0, done: false, checks: {} });
      if (!l.done) l.slide = Math.max(l.slide, n);
    });
    window.scrollTo({ top: 0 });
  };

  const answer = (v: boolean) =>
    update((st) => {
      const l = (st.lessons[id] ||= { slide: 0, done: false, checks: {} });
      l.checks ||= {};
      if (l.checks[i] !== undefined) return;
      l.checks[i] = v;
      if (v === slide.check!.answer) addXp(st, 5);
    });

  const finish = () => {
    update((st) => {
      const l = (st.lessons[id] ||= { slide: 0, done: false, checks: {} });
      if (!l.done) addXp(st, 20);
      l.done = true;
      l.slide = 0;
    });
    setFinished(true);
    window.scrollTo({ top: 0 });
  };

  if (finished) {
    const nextUnit = UNITS[UNITS.findIndex((x) => x.id === id) + 1];
    const hasStages = (STAGES[id] || []).length > 0;
    return (
      <div className="lesson done-screen">
        <PartyPopper size={44} className="party" />
        <h1>{u.no === 0 ? "오리엔테이션 완료!" : `${u.no}강 강의 완료!`}</h1>
        <p className="muted">+20 XP. 이제 배운 걸 실전 문제로 확인해 볼까요?</p>
        <div className="row-btns">
          {hasStages && <button className="btn primary lg" onClick={() => nav(`/u/${id}/s/0`)}>{stageName(id, 0)} 시작</button>}
          {!hasStages && nextUnit && <button className="btn primary lg" onClick={() => nav(`/u/${nextUnit.id}/lesson`)}>{nextUnit.no}강 {nextUnit.title} 시작</button>}
          {id !== "tip" && <Link className="btn lg" to={`/u/${id}/notes`}>핵심 노트로 정리</Link>}
          <Link className="btn lg" to={`/u/${id}`}>강의 목차</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="lesson">
      <div className="lesson-top">
        <Link to={`/u/${id}`} className="back"><X size={16} /> {u.no === 0 ? "오리엔테이션" : `${u.no}강 ${u.title}`}</Link>
        <span className="muted num">{i + 1} / {u.slides.length}</span>
      </div>
      <div className="dots" aria-hidden>
        {u.slides.map((_, k) => <span key={k} className={k < i ? "past" : k === i ? "cur" : ""} />)}
      </div>

      {i === 0 && <p className="hook">“{u.hook}”</p>}

      <article className="slide">
        <h2>{slide.title}</h2>
        <Md src={slide.body} />
        {slide.analogy && (
          <div className="callout analogy">
            <Lightbulb size={18} />
            <div><b>이렇게 생각해 보세요</b><p><Inline text={slide.analogy} /></p></div>
          </div>
        )}
        {slide.trap && (
          <div className="callout trap">
            <TriangleAlert size={18} />
            <div><b>시험 함정</b><p><Inline text={slide.trap} /></p></div>
          </div>
        )}
        {slide.check && <OX key={`${id}-${i}`} c={slide.check} answered={checkAnswered} onAnswer={answer} />}
        <FollowUp
          key={`fu-${id}-${i}`}
          refKey={`lesson:${id}:${i}`}
          title={`${u.no === 0 ? "오리엔테이션" : `${u.no}강`} · ${slide.title}`}
          suggestions={[
            "이 슬라이드의 내용은 시험에서 어떤 단서로 알아볼 수 있나요?",
            "작은 예시를 하나 들어, 어떤 원리로 그 결과가 나오는지 설명해 주세요.",
            slide.check ? "이 O/X 문제의 답이 반대로 바뀌려면 어떤 조건이 달라져야 하나요?"
              : slide.trap ? "이 시험 함정에 빠지지 않으려면 어떤 조건을 먼저 확인해야 하나요?"
              : "이 개념과 가장 자주 헷갈리는 개념은 무엇이고, 어떻게 구분하나요?",
          ]}
          context={[
            `강의: ${u.no}강 ${u.title} — ${i + 1}장 「${slide.title}」`,
            slide.body,
            slide.analogy ? `비유: ${slide.analogy}` : "",
            slide.trap ? `시험 함정: ${slide.trap}` : "",
            slide.check ? `체크 문제(O/X): ${slide.check.q} → ${slide.check.answer ? "O" : "X"}. ${slide.check.why}` : "",
          ].filter(Boolean).join("\n\n")}
        />
      </article>

      <nav className="lesson-nav">
        <button className="btn" disabled={i === 0} onClick={() => go(i - 1)}><ChevronLeft size={16} /> 이전</button>
        {last ? (
          <button className="btn primary" disabled={needCheck} onClick={finish}>강의 마치기</button>
        ) : (
          <button className="btn primary" disabled={needCheck} onClick={() => go(i + 1)}>
            {needCheck ? "체크 문제를 풀어 보세요" : <>다음 <ChevronRight size={16} /></>}
          </button>
        )}
      </nav>
    </div>
  );
}
