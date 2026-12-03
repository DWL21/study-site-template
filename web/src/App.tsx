import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Flame, Moon, Sun, Target, TerminalSquare, Zap } from "lucide-react";
import Home from "./pages/Home";
import Unit from "./pages/Unit";
import Lesson from "./pages/Lesson";
import Notes from "./pages/Notes";
import Stage from "./pages/Stage";
import Review from "./pages/Review";
import Exam from "./pages/Exam";
import Entry from "./pages/Entry";
import QaLog from "./pages/QaLog";
import QuestionPage from "./pages/QuestionPage";
import LabList from "./pages/LabList";
import LabIde from "./pages/LabIde";
import Drill from "./pages/Drill";
import Follow from "./pages/Follow";
import LabDrill from "./pages/LabDrill";
import { useSync } from "./sync";
import { setTheme, streak, useProgress } from "./progress";
import { SITE } from "./site";
import { LABS } from "./data/labs";
import { FOLLOWS } from "./data/follow";

function ThemeButton() {
  const toggle = () => {
    const cur = document.documentElement.dataset.theme;
    const dark = cur ? cur === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    setTheme(dark ? "light" : "dark");
  };
  return (
    <button type="button" className="icon-btn" onClick={toggle} aria-label="화면 밝기 바꾸기">
      <Sun className="only-dark" size={18} />
      <Moon className="only-light" size={18} />
    </button>
  );
}

function Header() {
  const s = useProgress();
  const days = streak(s);
  return (
    <header className="top">
      <div className="top-in">
        <Link to="/" className="brand">
          <span className="logo" aria-hidden />
          <span>{SITE.brand[0]} <b>{SITE.brand[1]}</b></span>
        </Link>
        <div className="top-stats">
          <Link to="/drill" className="stat-pill lab-pill" title="객관식 N제"><Target size={15} /> <span className="pill-t">N제</span></Link>
          {(LABS.length > 0 || FOLLOWS.length > 0) && <Link to="/lab" className="stat-pill lab-pill" title="실습 모드"><TerminalSquare size={15} /> <span className="pill-t">실습</span></Link>}
          <span className="stat-pill" title="연속 학습일"><Flame size={15} /> <b className="num">{days}</b>일</span>
          <span className="stat-pill" title="경험치"><Zap size={15} /> <b className="num">{s.xp}</b> XP</span>
          <ThemeButton />
        </div>
      </div>
    </header>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const sync = useSync();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // 비밀번호를 아직 안 넣었거나 바뀐 경우 입장 화면
  if (sync === "off" || sync === "badkey") return <main className="wrap"><Entry expired={sync === "badkey"} /></main>;
  // 실습 문제 화면은 VS Code 처럼 화면 전체를 쓴다
  if (/^\/(lab|follow)\/[^/]+/.test(pathname)) {
    return (
      <>
        <Header />
        <Routes>
          <Route path="/lab/:id" element={<LabIde />} />
          <Route path="/follow/:id" element={<Follow />} />
        </Routes>
      </>
    );
  }
  return (
    <>
      <Header />
      <main className="wrap">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/u/:id" element={<Unit />} />
          <Route path="/u/:id/lesson" element={<Lesson />} />
          <Route path="/u/:id/notes" element={<Notes />} />
          <Route path="/u/:id/s/:n" element={<Stage />} />
          <Route path="/review" element={<Review />} />
          <Route path="/exam" element={<Exam />} />
          <Route path="/qa" element={<QaLog />} />
          <Route path="/q/:qid" element={<QuestionPage />} />
          <Route path="/lab" element={<LabList />} />
          <Route path="/drill" element={<Drill />} />
          <Route path="/follow/:id" element={<Follow />} />
          <Route path="/practice" element={<LabDrill />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
