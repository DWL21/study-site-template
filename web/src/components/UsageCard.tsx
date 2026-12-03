import { useEffect, useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { apiBase, authHeader } from "../sync";

import ModelPicker from "./ModelPicker";

type Win = { usedPercent: number; windowSeconds: number; resetAt: number | null } | null;
type Usage = {
  codex: { plan: string | null; limitReached: boolean; primary: Win; secondary: Win } | null;
  qa: { total: number; today: number; week: number; avgMs: number } | null;
};

const until = (at: number) => {
  const m = Math.max(0, Math.round((at - Date.now()) / 60_000));
  if (m < 60) return `${m}분 뒤`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}시간 ${m % 60}분 뒤`;
  return new Date(at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit" });
};

function Bar({ label, w }: { label: string; w: Win }) {
  if (!w) return null;
  const pct = Math.min(100, Math.max(0, w.usedPercent));
  return (
    <div className="use-row">
      <span className="use-label">{label}</span>
      <span className={`use-bar${pct >= 90 ? " hot" : pct >= 70 ? " warm" : ""}`}><i style={{ width: `${pct}%` }} /></span>
      <span className="use-pct num">{pct}%</span>
      {w.resetAt && <span className="muted small use-reset">{until(w.resetAt)} 초기화</span>}
    </div>
  );
}

/** 꼬리 질문에 쓰는 pahidc Codex(ChatGPT 계정) 한도와 질문 수. 기록 화면을 열 때 한 번만 불러온다. */
export default function UsageCard() {
  const [u, setU] = useState<Usage | null | "err">(null);
  useEffect(() => {
    fetch(`${apiBase}/usage`, { headers: authHeader() })
      .then((r) => (r.ok ? r.json() : "err"))
      .then(setU)
      .catch(() => setU("err"));
  }, []);

  return (
    <section className="use-card">
      <h3><Gauge size={16} /> 사용량{u && u !== "err" && u.codex && <span className="muted small"> · Codex {u.codex.plan}</span>}</h3>
      <ModelPicker />
      {u === null && <p className="muted small loading"><Loader2 size={14} className="spin" /> 불러오는 중…</p>}
      {u === "err" && <p className="muted small">사용량을 불러오지 못했어요.</p>}
      {u && u !== "err" && (
        <>
          {u.codex ? (
            <>
              {u.codex.limitReached && <p className="sync-state badkey">Codex 한도에 닿았어요. 초기화될 때까지 꼬리 질문이 실패할 수 있어요.</p>}
              <Bar label="5시간" w={u.codex.primary} />
              <Bar label="주간" w={u.codex.secondary} />
            </>
          ) : (
            <p className="muted small">Codex 한도를 불러오지 못했어요 (pahidc 프록시 확인).</p>
          )}
          {u.qa && (
            <p className="muted small use-qa">
              꼬리 질문 오늘 <b className="num">{u.qa.today}</b> · 7일 <b className="num">{u.qa.week}</b> · 전체 <b className="num">{u.qa.total}</b>
              {u.qa.total > 0 && <> · 평균 응답 <b className="num">{(u.qa.avgMs / 1000).toFixed(1)}초</b></>}
            </p>
          )}
        </>
      )}
    </section>
  );
}
