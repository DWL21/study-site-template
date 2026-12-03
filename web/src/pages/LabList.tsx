import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, CircleCheck, CircleDashed, Code2, Keyboard, Star, TerminalSquare } from "lucide-react";
import { FOLLOWS } from "../data/follow";
import { LABS } from "../data/labs";
import { UNIT_BY_ID } from "../data/lessons";
import { useProgress } from "../progress";

const LEVEL = ["", "기초", "보통", "도전"];

/** 실습 모드 목록: 강의 순서대로 */
export default function LabList() {
  const s = useProgress();
  const groups: { unit: string; labs: typeof LABS }[] = [];
  for (const l of LABS) {
    const g = groups.find((x) => x.unit === l.unit);
    if (g) g.labs.push(l); else groups.push({ unit: l.unit, labs: [l] });
  }
  groups.sort((a, b) => (UNIT_BY_ID[a.unit]?.no ?? 99) - (UNIT_BY_ID[b.unit]?.no ?? 99));
  const passed = LABS.filter((l) => s.labs[l.id]?.passed).length;

  return (
    <div className="lab-list">
      <Link to="/" className="back"><ChevronLeft size={16} /> 전체 과정</Link>
      <h1><TerminalSquare size={26} /> 실습 모드</h1>
      <p className="muted">
        VS Code 같은 화면에서 C 코드와 셸 스크립트를 직접 짜고, 실제 Linux(gcc·bash, Docker 격리)에서 실행·채점합니다.
        <br />통과 <b className="num">{passed}</b> / {LABS.length}
      </p>
      <Link to="/practice" className="follow-next ld-entry">
        <span><span className="muted small">제출마다 Codex 채점 · 약점 문제 자동 추가 · 재생목록 편집</span><b>실습 드릴 시작</b><span className="muted small">재생목록 {Object.keys(s.lq).length}문제 · 채점 기록 {Object.keys(s.lh).length}</span></span>
        <ArrowRight size={18} />
      </Link>

      <section className="follow-sec">
        <h2><Keyboard size={20} /> 따라하기 드릴</h2>
        <p className="muted small">강의 자료에 나온 핵심 코드 {FOLLOWS.length}개를 강의 순서대로, 단계별 설명과 함께 VS Code 같은 화면에서 한 글자씩 따라 칩니다(헤더는 미리 채워 둠). ★ 1 따라 쓰기 → ★ 2 빈칸 채우기 → ★ 3 외워 쓰기. 다 치면 실제로 컴파일·실행돼요.</p>
        {(() => {
          const rec = [...FOLLOWS].sort((a, b) => (s.follow[a.id]?.lv || 0) - (s.follow[b.id]?.lv || 0))[0];
          const lv = s.follow[rec.id]?.lv || 0;
          return lv < 3 && (
            <Link to={`/follow/${rec.id}`} className="follow-next">
              <span><span className="muted small">다음 추천</span><b>{rec.title}</b><span className="muted small">{lv + 1}단계부터</span></span>
              <ArrowRight size={18} />
            </Link>
          );
        })()}
        {[...new Set(FOLLOWS.map((x) => x.unit))].sort((a, b) => (UNIT_BY_ID[a]?.no ?? 99) - (UNIT_BY_ID[b]?.no ?? 99)).map((u) => (
          <div key={u} className="follow-unit">
            <h3>{UNIT_BY_ID[u] ? `${UNIT_BY_ID[u].no}강 ${UNIT_BY_ID[u].title}` : u}</h3>
            <div className="follow-grid">
              {FOLLOWS.filter((x) => x.unit === u).map((x) => {
                const r = s.follow[x.id];
                return (
                  <Link key={x.id} to={`/follow/${x.id}`} className={`follow-card ${r?.lv === 3 ? "done" : ""}`}>
                    <span className="follow-t">{x.title}</span>
                    <span className="follow-stars">{[1, 2, 3].map((n) => <Star key={n} size={13} fill={(r?.lv || 0) >= n ? "currentColor" : "none"} />)}</span>
                    {r && <span className="muted small num">{r.acc}% · {r.cpm}타 · {r.reps}회</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {groups.map((g) => {
        const u = UNIT_BY_ID[g.unit];
        return (
          <section key={g.unit} className="lab-group">
            <h2>{u ? `${u.no}강 ${u.title}` : g.unit}</h2>
            <ul>
              {g.labs.map((l) => {
                const r = s.labs[l.id];
                return (
                  <li key={l.id}>
                    <Link to={`/lab/${l.id}`} className={`lab-item ${r?.passed ? "done" : ""}`}>
                      {r?.passed ? <CircleCheck size={18} className="ok" /> : r?.tries ? <CircleDashed size={18} className="warn" /> : <Code2 size={18} />}
                      <span className="lab-t">{l.title}</span>
                      <span className={`lab-lv lv${l.level}`}>{LEVEL[l.level]}</span>
                      {r && !r.passed && r.tries > 0 && <span className="muted small num">{r.best}/{r.total}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
