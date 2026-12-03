import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookMarked, Check, MessageCircleQuestion, RotateCcw, Star, Target, TerminalSquare, Timer } from "lucide-react";
import { LABS } from "../data/labs";
import { FOLLOWS } from "../data/follow";
import { reviewStats } from "../drill/engine";
import { GEN_TOPICS } from "../drill/gens";
import { QUESTIONS } from "../bank";
import { PARTS, UNITS } from "../data/lessons";
import { nextStep, unitProgress } from "../flow";
import { useProgress } from "../progress";
import { resetEverywhere } from "../sync";
import { SITE } from "../site";

export default function Home() {
  const s = useProgress();
  const nav = useNavigate();
  const next = nextStep(s);
  const solved = Object.keys(s.answers).length;
  const correct = Object.values(s.answers).filter((a) => a.ok).length;
  const wrongN = Object.keys(s.wrong).length;
  const totalSteps = UNITS.reduce((a, u) => a + unitProgress(s, u.id).total, 0);
  const doneSteps = UNITS.reduce((a, u) => a + unitProgress(s, u.id).done, 0);
  const pct = Math.round((doneSteps / totalSteps) * 100);

  return (
    <div className="home">
      <section className="hero">
        <div>
          <p className="eyebrow">{SITE.eyebrow}</p>
          <h1>{SITE.hero[0]}<br />{SITE.hero[1]}</h1>
          <p className="muted">{SITE.heroSub}</p>
        </div>
        <button className="next-card" onClick={() => nav(next.to)}>
          <span className="next-k">지금 할 차례</span>
          <span className="next-t">{next.label}</span>
          <span className="next-s">{next.sub}</span>
          <span className="next-go">시작하기 <ArrowRight size={18} /></span>
        </button>
      </section>

      <section className="overview">
        <div className="ov">
          <span className="ov-k">전체 진도</span>
          <span className="ov-v num">{pct}%</span>
          <span className="bar"><span style={{ width: `${pct}%` }} /></span>
        </div>
        <div className="ov">
          <span className="ov-k">푼 문제</span>
          <span className="ov-v num">{solved}<small>/{QUESTIONS.length}</small></span>
          <span className="muted small">정답률 {solved ? Math.round((correct / solved) * 100) : 0}%</span>
        </div>
        <Link className="ov link" to="/review">
          <span className="ov-k"><BookMarked size={15} /> 오답 노트</span>
          <span className="ov-v num">{wrongN}</span>
          <span className="muted small">두 번 연속 맞히면 졸업</span>
        </Link>
        <Link className="ov link" to="/exam">
          <span className="ov-k"><Timer size={15} /> 실전 모의고사</span>
          <span className="ov-v num">{s.exams.length ? `${s.exams[s.exams.length - 1].score}/${s.exams[s.exams.length - 1].total}` : "—"}</span>
          <span className="muted small">{s.exams.length ? "최근 점수" : "강의를 마친 뒤 도전"}</span>
        </Link>
      </section>

      {(Object.keys(PARTS) as (keyof typeof PARTS)[]).map((part) => (
        <section key={part} className="part">
          <h2>{PARTS[part]}</h2>
          <ol className="path">
            {UNITS.filter((u) => u.part === part).map((u) => {
              const p = unitProgress(s, u.id);
              const complete = p.done === p.total;
              const current = next.to.startsWith(`/u/${u.id}/`);
              return (
                <li key={u.id}>
                  <Link to={`/u/${u.id}`} className={`unit ${complete ? "complete" : ""} ${current ? "current" : ""}`}>
                    <span className="unit-no num">{complete ? <Check size={18} /> : u.no}</span>
                    <span className="unit-body">
                      <span className="unit-t">{u.title}</span>
                      <span className="unit-s">{u.subtitle}</span>
                      <span className="bar sm"><span style={{ width: `${p.ratio * 100}%` }} /></span>
                    </span>
                    <span className="unit-r">
                      {p.maxStars > 0 && (
                        <span className="stars num"><Star size={14} /> {p.stars}/{p.maxStars}</span>
                      )}
                      {current && <span className="now">진행 중</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      <Link className="drill-entry" to="/drill">
        <Target size={22} />
        <span><b>객관식 N제</b><span className="muted small">{GEN_TOPICS.length ? "계산 문제는 숫자를 바꿔 무한히 · " : ""}즉시 채점 · 약점 주제 자동 보강 · 간격 늘려 가며 오답 복습</span></span>
        <span className="small num">{(() => { const r = reviewStats(s); return r.due ? `복습 ${r.due}` : `${s.drill._count?.n || 0}문제`; })()}</span>
      </Link>

      {(LABS.length > 0 || FOLLOWS.length > 0) && <Link className="lab-entry" to="/lab">
        <TerminalSquare size={22} />
        <span><b>실습 모드 · 실습 드릴</b><span className="muted small">VS Code 화면에서 C·셸 코드를 직접 짜고 실제 Linux 에서 채점 · 따라하기</span></span>
        <span className="muted small num">{Object.values(s.labs).filter((r) => r.passed).length}/{LABS.length}</span>
      </Link>}

      <Link className="qa-entry" to="/qa"><MessageCircleQuestion size={18} /> 꼬리 질문 기록 보기</Link>

      <footer className="foot">
        <span className="muted small">진도는 모든 기기에 자동으로 동기화됩니다.</span>
        <button
          className="lnk"
          onClick={() => {
            if (confirm("모든 기기의 진도와 XP, 오답 노트를 지울까요? 되돌릴 수 없습니다.")) {
              resetEverywhere().catch((e: Error) => alert(e.message));
            }
          }}
        >
          <RotateCcw size={13} /> 처음부터 다시
        </button>
      </footer>
    </div>
  );
}
