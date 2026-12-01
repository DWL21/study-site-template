import { useState } from "react";
import { Lock } from "lucide-react";
import { connect } from "../sync";
import { SITE } from "../site";

/** 입장 화면: 비밀번호를 Worker가 확인하면 이 기기에 기억하고, 이후 진도는 Worker → D1 로 동기화된다. */
export default function Entry({ expired }: { expired?: boolean }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(expired ? "비밀번호가 바뀌었어요. 다시 입력해 주세요." : "");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const r = await connect(pw.trim());
    setBusy(false);
    if (r === "badkey") setMsg("비밀번호가 맞지 않아요.");
    else if (r === "error") setMsg("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
  };

  return (
    <div className="entry">
      <span className="logo big" aria-hidden />
      <p className="eyebrow">{SITE.eyebrow}</p>
      <h1>{SITE.title}</h1>
      <form className="key-form" onSubmit={submit}>
        <label htmlFor="pw"><Lock size={15} /> 비밀번호</label>
        <div className="key-row">
          <input
            id="pw"
            type="password"
            autoComplete="current-password"
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <button className="btn primary" disabled={!pw.trim() || busy}>{busy ? "확인 중…" : "입장"}</button>
        </div>
        {msg && <p className="sync-state badkey">{msg}</p>}
        <p className="muted small">기기마다 처음 한 번만 입력하면 됩니다. 진도는 모든 기기에서 이어집니다.</p>
      </form>
    </div>
  );
}
