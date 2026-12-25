import { useEffect, useState } from "react";
import { rawJson, refreshAccessToken } from "../../api/auth";
import { ApiError } from "../../api/errors";
import { Button } from "../../components/ui/button";
import { useAuth } from "../auth/AuthContext";

type AssignmentFocus = { sessionId: string; classId: string; problemId: string };
type FocusEvent = { id: string; kind: string; occurred_at: string; duration_ms: number };
const activeKey = (userId: string) => "spnc-practice-focus-" + userId;
const queueKey = (userId: string, sessionId: string) => "spnc-practice-focus-events-" + userId + "-" + sessionId;

export function activatePracticeFocus(userId: string, data: AssignmentFocus) {
  sessionStorage.setItem(activeKey(userId), JSON.stringify(data));
  window.dispatchEvent(new CustomEvent("spnc-practice-focus-active"));
}
export function deactivatePracticeFocus(userId: string, sessionId: string) {
  try {
    const current = JSON.parse(sessionStorage.getItem(activeKey(userId)) ?? "null") as AssignmentFocus | null;
    if (current?.sessionId === sessionId) sessionStorage.removeItem(activeKey(userId));
  } catch { sessionStorage.removeItem(activeKey(userId)); }
  window.dispatchEvent(new CustomEvent("spnc-practice-focus-active"));
}

export function PracticeFocusGuard() {
  const { user } = useAuth();
  const [active, setActive] = useState<AssignmentFocus | null>(null);
  const [warning, setWarning] = useState(false);
  const [syncError, setSyncError] = useState(false);
  useEffect(() => {
    if (!user || user.role !== "STUDENT") return;
    const read = () => { try { setActive(JSON.parse(sessionStorage.getItem(activeKey(user.id)) ?? "null")); } catch { setActive(null); } };
    read();
    window.addEventListener("spnc-practice-focus-active", read);
    return () => window.removeEventListener("spnc-practice-focus-active", read);
  }, [user]);
  useEffect(() => {
    if (!active || !user || user.role !== "STUDENT") return;
    let enabled = true;
    let sending = false;
    let awaySince: number | null = null;
    let isAway = false;
    const key = queueKey(user.id, active.sessionId);
    const read = (): FocusEvent[] => { try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; } };
    const send = async () => {
      if (sending) return;
      const batch = read().slice(0, 50);
      if (!batch.length) return;
      sending = true;
      try {
        const post = () => rawJson(`/api/v1/my/practice/sessions/${active.sessionId}/focus-events`, { auth: true, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: batch }) });
        try { await post(); } catch (error) {
          if (!(error instanceof ApiError && error.status === 401 && await refreshAccessToken())) throw error;
          await post();
        }
        const ids = new Set(batch.map((event) => event.id));
        localStorage.setItem(key, JSON.stringify(read().filter((event) => !ids.has(event.id))));
        setSyncError(false);
      } catch { setSyncError(true); } finally { sending = false; }
    };
    const record = (kind: string, duration_ms = 0) => {
      if (!enabled) return;
      const event = { id: crypto.randomUUID(), kind, occurred_at: new Date().toISOString(), duration_ms: Math.min(duration_ms, 604800000) };
      try { localStorage.setItem(key, JSON.stringify([...read(), event].slice(-1000))); } catch { setSyncError(true); }
      void send();
    };
    const focusChanged = () => {
      const away = document.hidden || !document.hasFocus();
      if (away === isAway) return;
      isAway = away;
      if (away) { awaySince = Date.now(); setWarning(true); record("WINDOW_LEFT"); }
      else { record("WINDOW_RETURNED", awaySince === null ? 0 : Date.now() - awaySince); awaySince = null; }
    };
    const fullscreenChanged = () => { const isFullscreen = Boolean(document.fullscreenElement); record(isFullscreen ? "FULLSCREEN_ENTER" : "FULLSCREEN_EXIT"); setWarning(!isFullscreen); };
    const stop = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== active.sessionId) return;
      enabled = false;
      void send().finally(() => deactivatePracticeFocus(user.id, active.sessionId));
    };
    const unavailable = () => { record("FULLSCREEN_UNAVAILABLE"); setWarning(true); };
    record(document.fullscreenElement ? "FULLSCREEN_ENTER" : "FULLSCREEN_UNAVAILABLE");
    setWarning(!document.fullscreenElement);
    document.addEventListener("visibilitychange", focusChanged);
    window.addEventListener("blur", focusChanged);
    window.addEventListener("focus", focusChanged);
    document.addEventListener("fullscreenchange", fullscreenChanged);
    window.addEventListener("spnc-practice-focus-stop", stop);
    window.addEventListener("spnc-focus-unavailable", unavailable);
    window.addEventListener("online", send);
    const timer = window.setInterval(() => void send(), 5000);
    return () => {
      enabled = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", focusChanged);
      window.removeEventListener("blur", focusChanged);
      window.removeEventListener("focus", focusChanged);
      document.removeEventListener("fullscreenchange", fullscreenChanged);
      window.removeEventListener("spnc-practice-focus-stop", stop);
      window.removeEventListener("spnc-focus-unavailable", unavailable);
      window.removeEventListener("online", send);
    };
  }, [active, user]);
  if (!active || user?.role !== "STUDENT") return null;
  return <aside className="m-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" aria-label="Theo dõi toàn màn hình bài tập">
    <p role={warning ? "alert" : "status"}>{warning ? "Bạn đã rời cửa sổ bài tập hoặc thoát toàn màn hình. Sự kiện được ghi nhận để giáo viên xem." : "Đang ghi nhận trạng thái cửa sổ bài tập."}</p>
    {syncError && <p role="status" className="mt-1 text-xs">Dấu vết đang chờ đồng bộ; hãy giữ kết nối mạng.</p>}
    <Button size="sm" variant="outline" className="mt-2" onClick={() => {
      if (document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen().catch(() => window.dispatchEvent(new CustomEvent("spnc-focus-unavailable")));
      else window.dispatchEvent(new CustomEvent("spnc-focus-unavailable"));
    }}>Vào toàn màn hình</Button>
  </aside>;
}
