import { useSyncExternalStore } from "react";
import { merge, type State } from "./merge";
import { getState, onLocalChange, replaceFromSync, resetAll } from "./progress";
import { LS, SITE } from "./site";

/*
 * 자동 동기화. 브라우저는 D1에 직접 닿지 않고 항상 Worker(/api)를 거친다.
 * 기기마다 입장 비밀번호(Worker 비밀값 SYNC_KEY)를 한 번 입력해 두면 알아서 맞춘다.
 *
 * 최소 자동 동기화 (화면 없이 조용히 돈다)
 * - 올리기(PUT): 바뀐 게 있을 때만, 탭을 떠나거나 닫을 때 한 번(keepalive).
 *   탭을 오래 열어 둘 때를 대비해 보이는 동안에는 최대 5분에 한 번. PUT 응답이 합친 결과라 받아오기도 함께 끝난다.
 * - 받아오기(GET): 앱을 열 때, 그리고 5분 넘게 떠났다 돌아왔을 때만.
 *   마지막으로 받은 서버 버전(rev)을 보내 바뀐 게 없으면 304(본문 없음).
 * - 충돌은 기록마다 최신 변경이 이긴다(merge.ts).
 */

export type SyncStatus = "off" | "syncing" | "ok" | "offline" | "badkey" | "error";

const KEY_STORE = `${LS}syncKey`;
const META_STORE = `${LS}syncMeta`; // { rev, dirty } — 새로고침해도 안 보낸 변경을 기억
const PUSH_EVERY_MS = 5 * 60_000; // 보이는 동안 안 보낸 변경을 올리는 최대 간격
const PULL_AFTER_MS = 5 * 60_000; // 이만큼 떠났다 돌아오면 받아온다
// 커스텀 도메인은 Worker 라우트가 같은 출처 /api 를 받는다. pages.dev 주소에는 그 라우트가 없으므로 workers.dev 로 직접 간다.
const API = location.hostname.endsWith(".pages.dev") ? `https://${SITE.workerName}.${SITE.workersSubdomain}.workers.dev/api` : "/api";
export const apiBase = API;

let status: SyncStatus = getKey() ? "ok" : "off";
let lastAt = 0;
const subs = new Set<() => void>();
const set = (s: SyncStatus) => { status = s; subs.forEach((f) => f()); };

type Meta = { rev: number; dirty: boolean };
function meta(): Meta {
  try { return { rev: 0, dirty: false, ...JSON.parse(localStorage.getItem(META_STORE) || "{}") }; } catch { return { rev: 0, dirty: false }; }
}
function setMeta(m: Partial<Meta>) {
  try { localStorage.setItem(META_STORE, JSON.stringify({ ...meta(), ...m })); } catch { /* noop */ }
}

export function getKey(): string {
  try { return localStorage.getItem(KEY_STORE) || ""; } catch { return ""; }
}
export const authHeader = () => ({ Authorization: `Bearer ${getKey()}` });

export function useSync() {
  return useSyncExternalStore((f) => (subs.add(f), () => { subs.delete(f); }), () => status);
}

let inflight: Promise<void> | null = null;
let again = false;

/** 바뀐 게 있으면 올리고(합친 결과를 받음), 없으면 서버가 바뀌었을 때만 받아온다. */
export function syncNow(opts: { keepalive?: boolean } = {}): Promise<void> {
  if (!getKey()) { set("off"); return Promise.resolve(); }
  if (inflight) { again = true; return inflight; }
  inflight = (async () => {
    set("syncing");
    try {
      const { rev, dirty } = meta();
      const sent = getState();
      let res: Response;
      if (dirty) {
        const body = JSON.stringify({ state: sent });
        res = await fetch(`${API}/progress`, {
          method: "PUT",
          headers: { ...authHeader(), "Content-Type": "application/json" },
          body,
          keepalive: !!opts.keepalive && body.length < 60_000,
        });
      } else {
        res = await fetch(`${API}/progress?rev=${rev}`, { headers: authHeader() });
      }
      if (res.status === 401) { set("badkey"); return; }
      if (res.status === 304) { lastAt = Date.now(); set("ok"); return; }
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { state: State; rev: number };
      const changedMeanwhile = getState() !== sent;
      replaceFromSync(merge(getState(), data.state));
      setMeta({ rev: data.rev, dirty: changedMeanwhile });
      lastAt = Date.now();
      set("ok");
      if (changedMeanwhile) schedule();
    } catch {
      set(navigator.onLine ? "error" : "offline");
      if (meta().dirty) schedule(); // 실패하면 5분 뒤 다시
    } finally {
      inflight = null;
      if (again) { again = false; void syncNow(); }
    }
  })();
  return inflight;
}

/** 비밀번호를 확인하고 저장한다 */
export async function connect(key: string): Promise<"ok" | "badkey" | "error"> {
  try {
    const res = await fetch(`${API}/progress?rev=0`, { headers: { Authorization: `Bearer ${key}` } });
    if (res.status === 401) return "badkey";
    if (!res.ok) return "error";
    const data = (await res.json()) as { state: State; rev: number };
    localStorage.setItem(KEY_STORE, key);
    // 이 기기에 먼저 쌓인 진도가 있으면 서버와 합쳐 올린다
    const local = getState();
    replaceFromSync(merge(local, data.state));
    const remote = data.state.stamps || {};
    const hasLocal = Object.keys(local.stamps).some((p) => (local.stamps[p] || 0) > (remote[p] || 0));
    setMeta({ rev: data.rev, dirty: hasLocal });
    lastAt = Date.now();
    set("ok");
    if (hasLocal) void syncNow();
    return "ok";
  } catch {
    return "error";
  }
}

/** 모든 기기의 진도를 지운다 (초기화 시각이 올라가 다른 기기도 합칠 때 지운다) */
export async function resetEverywhere() {
  resetAll();
  await syncNow();
}

let pushTimer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  if (!getKey() || pushTimer) return;
  pushTimer = setTimeout(() => flush(), PUSH_EVERY_MS);
}
function flush(keepalive = false) {
  clearTimeout(pushTimer);
  pushTimer = undefined;
  if (meta().dirty) void syncNow({ keepalive });
}

export function startSync() {
  onLocalChange(() => {
    setMeta({ dirty: true });
    schedule();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush(true);
    else if (Date.now() - lastAt > PULL_AFTER_MS) void syncNow();
  });
  window.addEventListener("pagehide", () => flush(true));
  void syncNow();
}
