import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { rawJson, refreshAccessToken } from "../../api/auth";
import { ApiError } from "../../api/errors";
import { Button } from "../../components/ui/button";
import { useAuth } from "../auth/AuthContext";
import { getParticipation } from "./studentExamApi";

export const focusLabels: Record<string, string> = {
  FULLSCREEN_ENTER: "Vào toàn màn hình", FULLSCREEN_EXIT: "Thoát toàn màn hình",
  WINDOW_LEFT: "Rời cửa sổ / ẩn tab", WINDOW_RETURNED: "Quay lại cửa sổ",
  FULLSCREEN_UNAVAILABLE: "Chưa vào được toàn màn hình",
  EXAM_PAGE_LEFT: "Rời trang kỳ thi", EXAM_PAGE_RETURNED: "Quay lại trang kỳ thi",
};
type Event = { id: string; kind: string; occurred_at: string; duration_ms: number };
type ExamFocusSettings = { requireFullscreen: boolean; observeFocusEvents: boolean };
const focusSettingsKey = (userId: string) => "spnc-focus-settings-" + userId;
const defaultFocusSettings: ExamFocusSettings = { requireFullscreen: true, observeFocusEvents: true };
export function activateExamFocus(userId: string, examId: string, settings: ExamFocusSettings = defaultFocusSettings) {
  sessionStorage.setItem("spnc-focus-" + userId, examId);
  sessionStorage.setItem(focusSettingsKey(userId), JSON.stringify(settings));
  window.dispatchEvent(new CustomEvent("spnc-focus-active", { detail: { examId, settings } }));
}
export function ExamFocusGuard() {
  const { user } = useAuth();
  const location = useLocation();
  const [examId, setExamId] = useState<string | null>(null);
  const [settings, setSettings] = useState<ExamFocusSettings>(defaultFocusSettings);
  const [warning, setWarning] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  useEffect(() => {
    if (!user || user.role !== "STUDENT") return;
    const read = () => {
      setExamId(sessionStorage.getItem("spnc-focus-" + user.id));
      try {
        const next = { ...defaultFocusSettings, ...JSON.parse(sessionStorage.getItem(focusSettingsKey(user.id)) ?? "{}") };
        setSettings(next);
        if (!next.requireFullscreen) setWarning(false);
      } catch { setSettings(defaultFocusSettings); }
    };
    read();
    window.addEventListener("spnc-focus-active", read);
    return () => window.removeEventListener("spnc-focus-active", read);
  }, [user]);
  useEffect(() => {
    if (!examId || !user || user.role !== "STUDENT") return;
    const key = "spnc-focus-events-" + user.id + "-" + examId;
    let active = true;
    let sending = false;
    let leftAt: number | null = null;
    let isAway = false;
    const read = (): Event[] => { try { return JSON.parse(localStorage.getItem(key) ?? "[]"); } catch { return []; } };
    const send = async () => {
      if (sending) return;
      const batch = read().slice(0, 50);
      if (!batch.length) return;
      sending = true;
      try {
        const post = () => rawJson("/api/v1/my/exams/" + examId + "/focus-events", { auth: true, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ events: batch }) });
        try { await post(); } catch (error) {
          if (!(error instanceof ApiError && error.status === 401 && await refreshAccessToken())) throw error;
          await post();
        }
        const ids = new Set(batch.map(event => event.id));
        localStorage.setItem(key, JSON.stringify(read().filter(event => !ids.has(event.id))));
        setSyncError(false);
      } catch { setSyncError(true); } finally { sending = false; }
    };
    const record = (kind: string, duration_ms = 0) => {
      if (!active || !settingsRef.current.observeFocusEvents) return;
      const event = { id: crypto.randomUUID(), kind, occurred_at: new Date().toISOString(), duration_ms: Math.min(duration_ms, 604800000) };
      try { localStorage.setItem(key, JSON.stringify([...read(), event])); } catch { setSyncError(true); }
      void send();
    };
    const focusChanged = () => {
      const away = document.hidden || !document.hasFocus();
      if (away === isAway) return;
      isAway = away;
      if (away) { leftAt = Date.now(); if (settingsRef.current.requireFullscreen) setWarning(true); record("WINDOW_LEFT"); }
      else { record("WINDOW_RETURNED", leftAt === null ? 0 : Date.now() - leftAt); leftAt = null; if (settingsRef.current.requireFullscreen) setWarning(!document.fullscreenElement); }
    };
    const fullscreenChanged = () => {
      record(document.fullscreenElement ? "FULLSCREEN_ENTER" : "FULLSCREEN_EXIT");
      if (settingsRef.current.requireFullscreen) setWarning(!document.fullscreenElement);
    };
    const unavailable = () => { record("FULLSCREEN_UNAVAILABLE"); if (settingsRef.current.requireFullscreen) setWarning(true); };
    const routeChanged = (event: globalThis.Event) => record((event as CustomEvent<boolean>).detail ? "EXAM_PAGE_RETURNED" : "EXAM_PAGE_LEFT");
    const stopIfEnded = async () => {
      try {
        const participation = await getParticipation(examId);
        if (participation.status !== "IN_PROGRESS") {
          active = false;
          sessionStorage.removeItem("spnc-focus-" + user.id);
          if (!read().length) setExamId(null);
        }
      } catch { /* Retry while the server is unavailable. */ }
    };
    if (document.fullscreenElement) record("FULLSCREEN_ENTER");
    else if (settingsRef.current.requireFullscreen) record("FULLSCREEN_UNAVAILABLE");
    setWarning(settingsRef.current.requireFullscreen && !document.fullscreenElement);
    document.addEventListener("visibilitychange", focusChanged);
    window.addEventListener("blur", focusChanged);
    window.addEventListener("focus", focusChanged);
    document.addEventListener("fullscreenchange", fullscreenChanged);
    window.addEventListener("spnc-focus-unavailable", unavailable);
    window.addEventListener("spnc-focus-route", routeChanged);
    window.addEventListener("online", send);
    const timer = window.setInterval(() => { void send(); void stopIfEnded(); }, 5000);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", focusChanged);
      window.removeEventListener("blur", focusChanged);
      window.removeEventListener("focus", focusChanged);
      document.removeEventListener("fullscreenchange", fullscreenChanged);
      window.removeEventListener("spnc-focus-unavailable", unavailable);
      window.removeEventListener("spnc-focus-route", routeChanged);
      window.removeEventListener("online", send);
    };
  }, [examId, user]);
  const inExam = !!examId && location.pathname.startsWith("/student/exams/" + examId);
  useEffect(() => {
    if (examId) window.dispatchEvent(new CustomEvent("spnc-focus-route", { detail: inExam }));
  }, [examId, inExam]);
  if (!examId || user?.role !== "STUDENT" || (!settings.requireFullscreen && !settings.observeFocusEvents)) return null;
  return <aside className="m-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" aria-label="Theo dõi cửa sổ thi">
    <p role={warning ? "alert" : "status"}>{warning ? `Bạn đã rời cửa sổ thi hoặc chưa ở chế độ toàn màn hình.${settings.observeFocusEvents ? " Hoạt động này được ghi nhận để giáo viên xem." : " Vui lòng quay lại chế độ toàn màn hình."}` : settings.observeFocusEvents ? "Đang ghi nhận các dấu vết quan sát đã bật cho kỳ thi." : "Kỳ thi yêu cầu chế độ toàn màn hình."}</p>
    {settings.observeFocusEvents && <p className="mt-1 text-xs">Chuyển cửa sổ hoặc thông báo hệ thống có thể tạo dấu vết. Giáo viên xem xét bối cảnh; dấu vết không tự kết luận gian lận.</p>}
    {syncError && <p role="status">Dấu vết đang chờ gửi lại. Hãy giữ kết nối để đồng bộ.</p>}
    {settings.requireFullscreen && warning && <Button size="sm" variant="outline" className="mt-2" onClick={() => {
      if (document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen().catch(() => window.dispatchEvent(new CustomEvent("spnc-focus-unavailable")));
      else window.dispatchEvent(new CustomEvent("spnc-focus-unavailable"));
    }}>Vào toàn màn hình</Button>}
  </aside>;
}
