import type { KeyboardEvent } from "react";
import ElapsedTime from "./ElapsedTime";
import { Link } from "react-router-dom";
import { BookOpen, Check, CircleCheck, CircleX, Lightbulb, ListChecks, Loader2, RotateCcw, Sparkles, TriangleAlert, X } from "lucide-react";
import { answerOf, CAT, isAnswered, isPickAll, isRight, PASS_SCORE, pickCount, qKind, qLabel, qTitle, type MC, type Question, type W } from "../bank";
import type { Grade } from "../grade";
import { objectiveSuggestions } from "../followUpSuggestions";
import { Inline, Md } from "../md";
import FollowUp from "./FollowUp";

/** 꼬리 질문 때 Codex에 넘길 문제 맥락 */
export function questionContext(q: Question, pick?: string, grade?: Grade | null) {
  const head = [`주제: ${CAT[q.c]} · ${qLabel(q)} (${qKind(q)})`, `문제: ${q.q}`, q.x ? `제시 코드:\n${q.x.trimEnd()}` : ""];
  if (q.t === "mc") {
    return [
      ...head,
      `보기와 해설 (정답 ${pickCount(q)}개):`,
      ...q.o.map(([l, v, t, why]) => `${l}. ${t}  [${v === "+" ? "정답" : "오답"}] ${why}`),
      `정답: ${[...answerOf(q)].join(", ")}`,
      `정답을 가르는 기준: ${q.p}`,
      q.n ? `참고: ${q.n}` : "",
      pick !== undefined ? `학생의 선택: ${pick ? [...pick].join(", ") : "건너뜀"}` : "",
    ].filter(Boolean).join("\n");
  }
  return [
    ...head,
    `모범답안:\n${q.a}`,
    `채점 기준:\n${q.r.map((r, i) => `${i + 1}. ${r}`).join("\n")}`,
    pick !== undefined ? `학생 답안:\n${pick || "(건너뜀)"}` : "",
    grade ? `GPT 채점: ${grade.score}/10 — ${grade.feedback}` : "",
  ].filter(Boolean).join("\n");
}

export type GradeState = { grade?: Grade | null; loading?: boolean; error?: string; self?: boolean };

type Props = {
  q: Question;
  /** 객관식: 고른 보기 문자들, 서술형: 쓴 답안 */
  pick: string;
  onPick: (p: string) => void;
  /** 채점 결과·해설을 보여 줄지 */
  revealed: boolean;
  index?: string;
  /** 서술형 채점 상태 */
  gs?: GradeState;
  onSubmitAnswer?: () => void;
  onRegrade?: () => void;
  onSelfGrade?: (ok: boolean) => void;
};

export default function QuestionCard(props: Props) {
  const { q, index } = props;
  return (
    <article className="qcard">
      <div className="qmeta">
        {index && <span className="qno num">{index}</span>}
        <span>{CAT[q.c]}</span>
        <span className="dot" />
        <span className="muted">{qLabel(q)}</span>
        <span className={`pill ${q.t === "w" ? "pill-w" : ""}`}>{q.t === "mc" ? (isPickAll(q) ? "모두 고르기" : pickCount(q) > 1 ? `${pickCount(q)}개 고르기` : "객관식") : qKind(q)}</span>
      </div>
      <div className="qtext"><Md src={q.q} /></div>
      {q.x && <pre className="qcode">{q.x.trimEnd()}</pre>}
      {q.t === "mc" ? <McBody {...props} q={q} /> : <WBody {...props} q={q} />}
    </article>
  );
}

function McBody({ q, pick, onPick, revealed }: Props & { q: MC }) {
  const all = isPickAll(q);
  // "모두 고르시오" 는 개수 제한 없이 여러 개, 그 밖엔 정답 개수만큼
  const k = all ? q.o.length : pickCount(q);
  const ok = isRight(q, pick);
  const toggle = (l: string) => {
    if (revealed) return;
    if (k === 1) return onPick(pick === l ? "" : l);
    if (pick.includes(l)) return onPick(pick.replace(l, ""));
    if (pick.length >= k) return;
    onPick([...pick + l].sort().join(""));
  };
  return (
    <>
      <div className="opts" role={k === 1 ? "radiogroup" : "group"}>
        {q.o.map(([l, v, text, why]) => {
          const mine = pick.includes(l);
          let cls = "opt";
          if (!revealed && mine) cls += " picked";
          if (revealed) cls += v === "+" ? " right" : mine ? " wrong" : " dim";
          return (
            <button type="button" key={l} className={cls} onClick={() => toggle(l)} aria-pressed={mine} disabled={revealed}>
              <span className="bubble">{l}</span>
              <span className="otext">
                <span><Inline text={text} /></span>
                {revealed && (
                  <span className="owhy">
                    {v === "+" && <b className="tag ok">정답{mine ? " · 내 선택" : ""}</b>}
                    {v === "-" && mine && <b className="tag no">내 선택</b>}
                    <Inline text={why} />
                  </span>
                )}
              </span>
              {revealed && v === "+" && <Check className="omark ok" size={18} />}
              {revealed && v !== "+" && mine && <X className="omark no" size={18} />}
            </button>
          );
        })}
      </div>
      {revealed && (
        <section className="lecture">
          <div className={`verdict ${pick ? (ok ? "ok" : "no") : "skip"}`}>
            {pick ? (ok ? "정답이에요!" : "아쉬워요, 다시 짚어 볼게요") : "건너뛴 문제"}
            <span className="num"> · 정답 {[...answerOf(q)].join(", ")}</span>
          </div>
          <div className="lec-row key">
            <Lightbulb size={17} />
            <div>
              <h4>정답을 가르는 기준</h4>
              <p><Inline text={q.p} /></p>
            </div>
          </div>
          {q.n && (
            <div className="lec-row note">
              <TriangleAlert size={17} />
              <div>
                <h4>참고</h4>
                <p><Inline text={q.n} /></p>
              </div>
            </div>
          )}
          <Link className="lec-link" to={`/u/${q.c}/notes`}>‘{CAT[q.c]}’ 핵심 노트 다시 보기 →</Link>
          <FollowUp refKey={`q:${q.id}`} title={`${qLabel(q)} · ${qTitle(q)}`} context={questionContext(q, pick)}
            suggestions={objectiveSuggestions({
              pick, correct: ok,
              wrong: q.o.filter(([label, kind]) => kind !== "+" && pick.includes(label)).map(([label]) => label),
              multiple: all || k > 1, code: !!q.x,
            })}
          />
        </section>
      )}
    </>
  );
}

function GradingStatus() {
  return (
    <p className="grading">
      <Loader2 size={16} className="spin" aria-hidden="true" />
      <span>AI 채점 중… <ElapsedTime /></span>
    </p>
  );
}

function WBody({ q, pick, onPick, revealed, gs, onSubmitAnswer, onRegrade, onSelfGrade }: Props & { q: W }) {
  const g = gs?.grade;
  const submitOnShortcut = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!onSubmitAnswer || e.key !== "Enter" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.repeat && !revealed && !gs?.loading && isAnswered(q, pick)) onSubmitAnswer();
  };
  return (
    <>
      {q.short ? (
        <input
          className="w-input"
          onKeyDown={submitOnShortcut}
          aria-keyshortcuts={onSubmitAnswer ? "Enter" : undefined}
          value={pick}
          disabled={revealed || gs?.loading}
          onChange={(e) => onPick(e.target.value)}
          placeholder="답을 쓰세요"
          spellCheck={false}
        />
      ) : (
        <textarea
          className="w-input"
          onKeyDown={submitOnShortcut}
          aria-keyshortcuts={onSubmitAnswer ? "Enter" : undefined}
          value={pick}
          disabled={revealed || gs?.loading}
          onChange={(e) => onPick(e.target.value)}
          placeholder="답안을 쓰세요. 결론 → 이유(메커니즘) → 용어 순서로 쓰면 좋아요."
          rows={7}
          spellCheck={false}
        />
      )}

      {gs?.loading && <GradingStatus />}
      {gs?.error && !gs.loading && (
        <div className="grade-err">
          <p><TriangleAlert size={15} /> {gs.error}</p>
          <div className="row-btns">
            {onRegrade && <button type="button" className="btn" onClick={onRegrade}><RotateCcw size={14} /> 다시 채점</button>}
            {onSelfGrade && (
              <>
                <button type="button" className="btn" onClick={() => onSelfGrade(true)}><CircleCheck size={14} /> 맞은 걸로</button>
                <button type="button" className="btn" onClick={() => onSelfGrade(false)}><CircleX size={14} /> 틀린 걸로</button>
              </>
            )}
          </div>
        </div>
      )}

      {revealed && (
        <section className="lecture">
          {g ? (
            <div className={`verdict ${g.score >= PASS_SCORE ? "ok" : "no"}`}>
              <Sparkles size={16} /> GPT 채점 <span className="num">{g.score} / 10</span>
              <span className="muted small"> · {g.score >= PASS_SCORE ? "정답으로 인정" : `${PASS_SCORE}점 이상이면 정답`}</span>
            </div>
          ) : (
            <div className={`verdict ${!pick.trim() ? "skip" : gs?.self ? "ok" : "no"}`}>
              {!pick.trim() ? "건너뛴 문제" : gs?.self ? "스스로 맞음 처리" : "스스로 틀림 처리"}
            </div>
          )}
          {g && (g.feedback || g.missing.length > 0) && (
            <div className="lec-row key">
              <Sparkles size={17} />
              <div>
                <h4>채점 코멘트</h4>
                <Md src={g.feedback} />
                {g.missing.length > 0 && (
                  <ul className="missing">{g.missing.map((m, i) => <li key={i}><Inline text={m} /></li>)}</ul>
                )}
              </div>
            </div>
          )}
          <div className="lec-row">
            <BookOpen size={17} />
            <div>
              <h4>모범답안</h4>
              <Md src={q.a} />
            </div>
          </div>
          <div className="lec-row note">
            <ListChecks size={17} />
            <div>
              <h4>채점 기준</h4>
              <ul className="rubric">{q.r.map((r, i) => <li key={i}><Inline text={r} /></li>)}</ul>
            </div>
          </div>
          {g && onRegrade && <button type="button" className="lnk" onClick={onRegrade}><RotateCcw size={13} /> 다시 채점하기</button>}
          <Link className="lec-link" to={`/u/${q.c}/notes`}>‘{CAT[q.c]}’ 핵심 노트 다시 보기 →</Link>
          <FollowUp refKey={`q:${q.id}`} title={`${qLabel(q)} · ${qTitle(q)}`} context={questionContext(q, pick, g)}
            suggestions={[
              !pick.trim() ? "이 문제에 답할 때 어떤 개념부터 쓰고, 어떤 순서로 설명해야 하나요?"
                : g?.missing.length ? "제 답안에서 빠진 채점 기준을 짚고, 어떻게 보완할지 예시를 들어 주세요."
                : "제 답안에서 점수를 좌우한 핵심 문장이 무엇인지 짚어 주세요.",
              q.x ? "제시 코드의 실행 흐름을 단계별로 따라가며, 답안에 꼭 써야 할 근거를 알려 주세요."
                : "시험장에서 쓸 수 있는 짧은 답안으로 정리하고, 꼭 들어가야 할 용어를 알려 주세요.",
              "같은 개념을 다른 조건으로 물으면 답이 어떻게 달라지나요?",
            ]}
          />
        </section>
      )}
    </>
  );
}
