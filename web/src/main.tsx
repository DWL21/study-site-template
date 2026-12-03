import { StrictMode, useEffect, useState, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Loader2, RotateCcw } from "lucide-react";
import "./index.css";
import { startSync, useSync } from "./sync";
import { LS, SITE } from "./site";
import Entry from "./pages/Entry";
import { loadContent } from "./content";

try {
  const t = localStorage.getItem(`${LS}theme`);
  if (t) document.documentElement.dataset.theme = t;
} catch { /* noop */ }

startSync();

/**
 * 강의·문제는 R2 에 있어 입장(비밀번호) 뒤에 받는다. 받은 다음에 App 을 불러와야
 * 모듈을 불러올 때 문제 목록을 계산하는 코드(bank.ts 등)가 채워진 콘텐츠를 본다.
 */
function Boot() {
  const sync = useSync();
  const locked = sync === "off" || sync === "badkey";
  const [App, setApp] = useState<ComponentType | null>(null);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (locked || App) return;
    let alive = true;
    setErr("");
    loadContent()
      .then(() => import("./App"))
      .then((m) => { if (alive) setApp(() => m.default); })
      .catch((e: Error) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [locked, App, tries]);

  if (locked) return <main className="wrap"><Entry expired={sync === "badkey"} /></main>;
  if (App) return <App />;
  return (
    <main className="wrap boot">
      <span className="logo big" aria-hidden />
      <p className="eyebrow">{SITE.eyebrow}</p>
      {err ? (
        <>
          <p className="muted">{err}</p>
          <button className="btn" onClick={() => setTries((n) => n + 1)}><RotateCcw size={15} /> 다시 시도</button>
        </>
      ) : (
        <p className="muted"><Loader2 size={15} className="spin" /> 강의·문제를 불러오는 중…</p>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Boot />
    </BrowserRouter>
  </StrictMode>,
);
