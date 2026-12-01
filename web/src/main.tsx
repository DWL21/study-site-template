import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./index.css";
import { startSync } from "./sync";
import { LS } from "./site";

try {
  const t = localStorage.getItem(`${LS}theme`);
  if (t) document.documentElement.dataset.theme = t;
} catch { /* noop */ }

startSync();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
