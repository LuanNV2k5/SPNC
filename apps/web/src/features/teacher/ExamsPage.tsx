import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button as UiButton } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LoaderCircle, X } from "lucide-react";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { listAllClasses, listExams, keys, createExam, getExam, updateExam, listExamClasses, assignExamClass, listExamProblems, attachExamProblem, detachExamProblem, publishExam, cancelExam, deleteExam, reopenExam, getExamObservation } from "./teacherApi";
import { getProblem, listProblems } from "./problemApi";
import { ListPager } from "./ListPager";
import { api, call, type Schemas } from "../../api/client";
import { rawJson, refreshAccessToken } from "../../api/auth";
import { ApiError } from "../../api/errors";
import { Annotations } from "./Annotations";

type ExamFocusLog = { items: Array<{ student_id: string; full_name: string; events: Array<{ id: string; kind: string; occurred_at: string; received_at: string; duration_ms: number }> }> };
type ExamStudentProblemDetail = {
  exam_id: string; student_id: string; problem_id: string; problem_title: string; session_ids: string[];
  timeline: Array<{ id: string; session_id: string; event_type: string; occurred_at: string; verdict?: string | null }>;
  runs: ExamRunSummary[];
  input_description: string; output_description: string; description_saved_at: string | null;
  latest_run: ExamRunDetail | null;
  latest_submission: null | { created_at: string; status: string; verdict: string | null; score: number | null; passed_count: number | null; total_count: number | null; testcases: Array<{ passed: boolean | null; verdict: string | null; execution_time_ms: number | null; memory_used_kb: number | null }> };
};
type ExamRunSummary = { id: string; created_at: string; status: string; verdict: string | null; execution_time_ms: number | null };
type ExamRunDetail = ExamRunSummary & { session_id: string; execution_memory_kb: number | null; testcase_results: Record<string, unknown>; source_code: string | null; code_available: boolean };

const statusText: Record<string, string> = { DRAFT: "Bản nháp", SCHEDULED: "Đã lên lịch", ONGOING: "Đang diễn ra", ENDED: "Đã kết thúc", CANCELLED: "Đã hủy" };
const traceEventLabels: Record<string, string> = {
  PROBLEM_OPENED: "Mở đề", EDITOR_CHANGED: "Sửa code", RUN_CLICKED: "Bấm chạy thử",
  RUN_REQUESTED: "Gửi yêu cầu chạy thử", RUN_COMPLETED: "Có kết quả chạy thử",
  RUN_REQUEST_FAILED: "Chạy thử lỗi", SUBMISSION_CREATED: "Nộp bài",
  STUDENT_IO_DESCRIPTION_SAVED: "Lưu mô tả đầu vào / đầu ra", SESSION_CHECKPOINT: "Lưu mốc code",
  SESSION_ENDED: "Kết thúc phiên",
};
function participationDisplay(status: string, startedAt: string | null | undefined, examEndTime: string) {
  if (status === "COMPLETED") return { label: "Đã hoàn tất", className: "bg-emerald-100 text-emerald-800" };
  if (status === "CANCELLED") return { label: "Đã hủy", className: "bg-rose-100 text-rose-800" };
  if (Date.now() >= Date.parse(examEndTime)) return { label: "Hết giờ", className: "bg-amber-100 text-amber-800" };
  if (status === "IN_PROGRESS" || (status === "EXPIRED" && startedAt)) return { label: "Đang làm", className: "bg-sky-100 text-sky-800" };
  return { label: "Chưa vào", className: "bg-slate-100 text-slate-600" };
}
const observationPageSize = 100;
function examProblemCell(progress: Schemas["ExamProblemProgress"]) {
  if (!progress.opened) return { className: "border-slate-200 bg-slate-100 text-slate-500", value: "—", state: "Chưa mở" };
  if (progress.latest_score == null) return { className: "border-amber-200 bg-amber-100 text-amber-900", value: "Đã mở", state: "Đã mở, chưa chấm" };
  if (progress.latest_score <= 0) return { className: "border-rose-200 bg-rose-100 text-rose-800", value: `0/${progress.max_score}`, state: "Lần chấm gần nhất không có điểm" };
  if (progress.latest_score < progress.max_score) return { className: "border-emerald-200 bg-emerald-100 text-emerald-900", value: `${progress.latest_score}/${progress.max_score}`, state: "Có điểm, chưa đạt tối đa" };
  return { className: "border-emerald-600 bg-emerald-600 text-white", value: `${progress.latest_score}/${progress.max_score}`, state: "Đạt tối đa ở lần chấm gần nhất" };
}
const localDate = (value: string) => { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const isoDate = (value: string) => new Date(value).toISOString();
const windowDurationMinutes = (start: string, end: string) => {
  const startTime = Date.parse(start); const endTime = Date.parse(end);
  return Number.isFinite(startTime) && Number.isFinite(endTime) && endTime > startTime ? Math.round((endTime - startTime) / 60000) : null;
};

export function ExamsPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = examId === "new";
  const [examPage, setExamPage] = useState(1);
  const exams = useQuery({ queryKey: keys.exams(examPage), queryFn: () => listExams(examPage), enabled: !examId });
  const exam = useQuery({ queryKey: keys.exam(examId ?? ""), queryFn: () => getExam(examId!), enabled: !!examId && !isNew });
  const canConfigure = isNew || exam.data?.status === "DRAFT";
  const canAdjustOptions = isNew || exam.data?.status === "DRAFT" || (!!exam.data && !["ENDED", "CANCELLED"].includes(exam.data.status) && Date.now() < Date.parse(exam.data.end_time));
  const canAddProblems = canConfigure || (!!exam.data && exam.data.mode === "PRACTICE" && canAdjustOptions);
  const canEditDetails = isNew || canAdjustOptions;
  const classes = useQuery({ queryKey: ["t", "classes-picker"], queryFn: listAllClasses, enabled: !!examId && !isNew });
  const assigned = useQuery({ queryKey: keys.examClasses(examId ?? ""), queryFn: () => listExamClasses(examId!), enabled: !!examId && !isNew });
  const examProblems = useQuery({ queryKey: keys.examProblems(examId ?? ""), queryFn: () => listExamProblems(examId!), enabled: !!examId && !isNew });
  const [problemSearch, setProblemSearch] = useState("");
  const [problemPage, setProblemPage] = useState(1);
  const [debouncedProblemSearch, setDebouncedProblemSearch] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedProblemSearch(problemSearch), 300);
    return () => window.clearTimeout(timer);
  }, [problemSearch]);
  const problemSearchSettling = problemSearch.trim() !== debouncedProblemSearch.trim();
  const problems = useQuery({ queryKey: ["t", "problems", "exam-picker", problemPage, debouncedProblemSearch], queryFn: () => listProblems({ page: problemPage, search: debouncedProblemSearch.trim() || undefined }), enabled: !!examId && !isNew });
  const attachedProblemIds = (examProblems.data ?? []).map((item) => item.problem_id);
  const attachedProblems = useQuery({ queryKey: ["t", "exam-attached-problems", examId, attachedProblemIds], queryFn: async () => {
    const results = await Promise.allSettled(attachedProblemIds.map(getProblem));
    return new Map(results.flatMap((result, index) => result.status === "fulfilled" ? [[attachedProblemIds[index], result.value.title] as const] : []));
  }, enabled: !!examId && !isNew && attachedProblemIds.length > 0 });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [mode, setMode] = useState<"PRACTICE" | "EXAM">("EXAM");
  const [aiAssistanceEnabled, setAiAssistanceEnabled] = useState(false);
  const [viewResults, setViewResults] = useState(false);
  const [fullscreenRequired, setFullscreenRequired] = useState(true);
  const [observeFocusEvents, setObserveFocusEvents] = useState(true);
  const [requireIoExplanation, setRequireIoExplanation] = useState(false);
  const [preventPaste, setPreventPaste] = useState(false);
  const [problemId, setProblemId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [maxScore, setMaxScore] = useState<number | string>(100);
  const [page, setPage] = useState(1);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [selectedProblemId, setSelectedProblemId] = useState<string | null>(null);
  const lastSelectedProblemId = useRef<string | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try { const savedWidth = Number(localStorage.getItem("spnc-exam-options-width")); return Number.isFinite(savedWidth) && savedWidth >= 240 && savedWidth <= 520 ? savedWidth : 320; }
    catch { return 320; }
  });
  const [optionsCollapsed, setOptionsCollapsed] = useState(false);
  const [configCollapsed, setConfigCollapsed] = useState(false);
  const [problemsCollapsed, setProblemsCollapsed] = useState(false);
  const sidebarResizeRef = useRef<{ x: number; width: number } | null>(null);
  const layoutStyle = { "--exam-sidebar-width": `${sidebarWidth}px` } as CSSProperties;

  useEffect(() => { try { localStorage.setItem("spnc-exam-options-width", String(sidebarWidth)); } catch { /* Storage may be disabled by the browser. */ } }, [sidebarWidth]);

  const beginSidebarResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    sidebarResizeRef.current = { x: event.clientX, width: sidebarWidth };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveSidebarResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!sidebarResizeRef.current) return;
    const nextWidth = sidebarResizeRef.current.width + event.clientX - sidebarResizeRef.current.x;
    setSidebarWidth(Math.max(240, Math.min(520, nextWidth)));
  };
  const endSidebarResize = () => { sidebarResizeRef.current = null; };
  const keyboardSidebarResize = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      setSidebarWidth(value => Math.max(240, Math.min(520, value + (event.key === "ArrowRight" ? 20 : -20))));
    }
  };

  useEffect(() => {
    if (!exam.data) return;
    setTitle(exam.data.title); setDescription(exam.data.description ?? "");
    setStart(localDate(exam.data.start_time)); setEnd(localDate(exam.data.end_time));
    setMode(exam.data.mode as "PRACTICE" | "EXAM"); setAiAssistanceEnabled(exam.data.ai_assistance_enabled);
    setViewResults(exam.data.allow_view_result_after);
    setFullscreenRequired(exam.data.fullscreen_required); setObserveFocusEvents(exam.data.observe_focus_events);
    setRequireIoExplanation(exam.data.require_io_explanation);
    setPreventPaste(exam.data.prevent_paste);
  }, [exam.data]);

  const refresh = () => { void qc.invalidateQueries({ queryKey: keys.exams() }); if (examId && !isNew) { void qc.invalidateQueries({ queryKey: keys.exam(examId) }); void qc.invalidateQueries({ queryKey: keys.examClasses(examId) }); void qc.invalidateQueries({ queryKey: keys.examProblems(examId) }); void qc.invalidateQueries({ queryKey: ["t", "exam-observation", examId] }); } };
  const derivedDuration = windowDurationMinutes(!isNew && !canConfigure && exam.data ? localDate(exam.data.start_time) : start, end);
  const save = useMutation({ mutationFn: () => isNew ? createExam({ title, description: description || null, start_time: isoDate(start), end_time: isoDate(end), duration_minutes: derivedDuration, allow_view_result_after: viewResults, mode, ai_assistance_enabled: mode === "PRACTICE" && aiAssistanceEnabled, fullscreen_required: fullscreenRequired, observe_focus_events: observeFocusEvents, require_io_explanation: requireIoExplanation, prevent_paste: preventPaste }) : updateExam(examId!, { title, description, ...(canConfigure ? { start_time: isoDate(start) } : {}), end_time: isoDate(end), duration_minutes: derivedDuration, allow_view_result_after: viewResults, mode, ai_assistance_enabled: mode === "PRACTICE" && aiAssistanceEnabled, fullscreen_required: fullscreenRequired, observe_focus_events: observeFocusEvents, require_io_explanation: requireIoExplanation, prevent_paste: preventPaste }), onSuccess: (saved) => { refresh(); if (isNew) navigate(`/teacher/exams/${saved.id}`, { replace: true }); } });
  const saveOptions = useMutation({ mutationFn: () => updateExam(examId!, { allow_view_result_after: viewResults, mode, ai_assistance_enabled: mode === "PRACTICE" && aiAssistanceEnabled, fullscreen_required: fullscreenRequired, observe_focus_events: observeFocusEvents, require_io_explanation: requireIoExplanation, prevent_paste: preventPaste }), onSuccess: refresh });
  const assignClass = useMutation({ mutationFn: () => assignExamClass(examId!, selectedClassId), onSuccess: () => { setSelectedClassId(""); refresh(); } });
  const attachProblem = useMutation({ mutationFn: () => attachExamProblem(examId!, problemId!, examProblems.data?.length ?? 0, Number(maxScore)), onSuccess: () => { setProblemId(null); refresh(); } });
  const removeProblem = useMutation({ mutationFn: (id: string) => detachExamProblem(examId!, id), onSuccess: refresh });
  const publish = useMutation({ mutationFn: () => publishExam(examId!), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (reason: string) => cancelExam(examId!, reason), onSuccess: refresh });
  const deleteDraft = useMutation({ mutationFn: () => deleteExam(examId!), onSuccess: () => { void qc.invalidateQueries({ queryKey: keys.exams() }); navigate("/teacher/exams", { replace: true }); } });
  const reopen = useMutation({ mutationFn: () => reopenExam(examId!), onSuccess: refresh });
  const observation = useQuery({ queryKey: keys.examObservation(examId ?? "", page), queryFn: () => getExamObservation(examId!, page, observationPageSize), enabled: !!examId && !isNew, refetchInterval: 5000 });
  const examFocus = useQuery({
    queryKey: ["exam-focus", examId],
    queryFn: async () => {
      const read = () => rawJson<ExamFocusLog>(`/api/v1/exams/${examId}/focus-events`, { auth: true });
      try { return await read(); } catch (error) {
        if (!(error instanceof ApiError && error.status === 401 && await refreshAccessToken())) throw error;
        return read();
      }
    },
    enabled: !!examId && !isNew && !!selectedStudentId,
    refetchInterval: 5000,
  });
  const examStatistics = useQuery({
    queryKey: ["statistics", "exam", examId],
    queryFn: () => call(api.GET("/api/v1/exams/{exam_id}/statistics", { params: { path: { exam_id: examId! } } })),
    enabled: !!examId && !isNew && !!selectedStudentId,
  });
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(); };

  if (!examId) return <div className="space-y-6"><PageHeader eyebrow="Không gian giảng viên" title="Kỳ thi" description="Lập lịch thi, chọn lớp và đề bài, theo dõi tình trạng tham gia." action={<UiButton asChild><Link to="/teacher/exams/new">Tạo kỳ thi</Link></UiButton>} /><ErrorAlert error={exams.error} />{exams.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>}{exams.data && exams.data.items.length === 0 && <Card><CardContent className="space-y-4 py-10 text-center"><p className="font-semibold">Chưa có kỳ thi</p><UiButton asChild><Link to="/teacher/exams/new">Tạo kỳ thi đầu tiên</Link></UiButton></CardContent></Card>}{!!exams.data?.items.length && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Tên kỳ thi</th><th className="p-4">Thời gian</th><th className="p-4">Trạng thái</th></tr></thead><tbody className="divide-y divide-slate-100">{exams.data.items.map((item) => <tr key={item.id} className="cursor-pointer transition-colors hover:bg-blue-50/60 focus-visible:bg-blue-50/60" tabIndex={0} aria-label={`Mở kỳ thi ${item.title}`} onClick={() => navigate(`/teacher/exams/${item.id}`)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(`/teacher/exams/${item.id}`); } }}><td className="p-4"><strong>{item.title}</strong><p className="text-xs text-slate-500">{item.description}</p></td><td className="p-4">{new Date(item.start_time).toLocaleString("vi-VN")}<p className="text-xs text-slate-500">đến {new Date(item.end_time).toLocaleString("vi-VN")}</p></td><td className="p-4"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{statusText[item.status] ?? item.status}</span></td></tr>)}</tbody></table></div><ListPager total={exams.data.total} page={examPage} onChange={setExamPage} /></Card>}</div>;

  const classesById = new Map((classes.data?.items ?? []).map((item) => [item.id, item.name]));
  const assignedClassIds = new Set((assigned.data ?? []).map((item) => item.class_id));
  const availableClasses = (classes.data?.items ?? []).filter((item) => !assignedClassIds.has(item.id));
  const problemsById = new Map([...(problems.data?.items ?? []).map((item) => [item.id, item.title] as const), ...(attachedProblems.data?.entries() ?? [])]);
  return <div className="space-y-6"><PageHeader eyebrow="Không gian giảng viên" title={isNew ? "Tạo kỳ thi" : exam.data?.title ?? "Kỳ thi"} action={<div className="flex flex-wrap items-center gap-2"><UiButton asChild variant="outline"><Link to="/teacher/exams">Danh sách kỳ thi</Link></UiButton>{!isNew && exam.data?.status === "DRAFT" && <><UiButton onClick={() => publish.mutate()} disabled={publish.isPending}>Phát hành</UiButton><UiButton variant="destructive" disabled={deleteDraft.isPending} onClick={() => { if (window.confirm("Xóa vĩnh viễn kỳ thi bản nháp này? Việc xóa không thể hoàn tác.")) deleteDraft.mutate(); }}>{deleteDraft.isPending ? "Đang xóa…" : "Xóa kỳ thi"}</UiButton></>}{!isNew && exam.data?.status === "CANCELLED" && <UiButton onClick={() => { if (window.confirm("Mở lại kỳ thi thành bản nháp để chỉnh sửa và phát hành lại? Lịch sử hủy được giữ trong nhật ký.")) reopen.mutate(); }} disabled={reopen.isPending}>{reopen.isPending ? "Đang mở lại…" : "Mở lại kỳ thi"}</UiButton>}{!isNew && exam.data && ["DRAFT", "SCHEDULED"].includes(exam.data.status) && <UiButton variant="destructive" disabled={cancel.isPending} onClick={() => { const reason = window.prompt("Lý do hủy kỳ thi:"); if (reason?.trim()) cancel.mutate(reason.trim()); }}>Hủy kỳ thi</UiButton>}</div>} />
    {!isNew && exam.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>}<ErrorAlert error={exam.error ?? publish.error ?? cancel.error ?? deleteDraft.error ?? reopen.error} />
    {(isNew || exam.data) && <div className={`exam-detail-layout${optionsCollapsed ? " is-collapsed" : ""}`} style={layoutStyle}>
      <aside className={`exam-detail-sidebar${optionsCollapsed ? " is-collapsed" : ""}`}>
        {optionsCollapsed ? <button type="button" className="exam-options-expand" aria-label="Mở tùy chọn kỳ thi" title="Mở tùy chọn kỳ thi" aria-expanded="false" onClick={() => setOptionsCollapsed(false)}><ChevronRight size={20} /></button> : <>
        <Card><CardContent className="space-y-4 pt-6">
        <div className="flex items-start justify-between gap-2"><div><h3 className="text-lg font-bold">Tùy chọn kỳ thi</h3><p className="mt-1 text-sm text-slate-500">Các lựa chọn này có thể điều chỉnh khi kỳ thi chưa kết thúc.</p></div><button type="button" className="exam-options-collapse" aria-label="Thu gọn tùy chọn kỳ thi" title="Thu gọn tùy chọn kỳ thi" aria-expanded="true" onClick={() => setOptionsCollapsed(true)}><ChevronLeft size={20} /></button></div>
        <label className="block rounded-xl border p-4"><span className="mb-2 block font-semibold">Chế độ</span><select className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm" value={mode} onChange={e => { const next = e.currentTarget.value as "PRACTICE" | "EXAM"; setMode(next); setAiAssistanceEnabled(next === "PRACTICE"); setFullscreenRequired(next === "EXAM"); }} disabled={!canAdjustOptions}><option value="PRACTICE">Luyện tập</option><option value="EXAM">Thi</option></select><span className="mt-2 block text-xs leading-5 text-slate-500">Luyện tập cho phép AI và không bắt buộc toàn màn hình mặc định. Chế độ Thi tắt AI và yêu cầu toàn màn hình mặc định.</span></label>
        <label className={`block rounded-xl border p-4 ${fullscreenRequired ? "border-blue-200 bg-blue-50/50" : ""}`}><span className="flex items-center justify-between gap-3"><span className="font-semibold">Làm bài toàn màn hình</span><input type="checkbox" checked={fullscreenRequired} onChange={e => setFullscreenRequired(e.currentTarget.checked)} disabled={!canAdjustOptions} aria-label="Bắt buộc làm bài toàn màn hình" className="size-4 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-600">{fullscreenRequired ? "Sinh viên cần vào toàn màn hình; thoát ra sẽ được ghi nhận nếu bật theo dõi." : "Sinh viên có thể làm bài mà không cần toàn màn hình."}</span></label>
        <label className={`block rounded-xl border p-4 ${observeFocusEvents ? "border-blue-200 bg-blue-50/50" : ""}`}><span className="flex items-center justify-between gap-3"><span className="font-semibold">Ghi nhận dấu vết quan sát</span><input type="checkbox" checked={observeFocusEvents} onChange={e => setObserveFocusEvents(e.currentTarget.checked)} disabled={!canAdjustOptions} aria-label="Ghi nhận dấu vết quan sát" className="size-4 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-600">{observeFocusEvents ? "Đang ghi nhận trạng thái cửa sổ và trang thi." : "Hệ thống sẽ không lưu các mốc quan sát mới."}</span>{observeFocusEvents && <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-500"><li>Rời tab hoặc cửa sổ và quay lại</li><li>Thoát hoặc vào lại chế độ toàn màn hình</li><li>Rời trang kỳ thi và quay lại</li></ul>}</label>
        <label className={`block rounded-xl border p-4 ${requireIoExplanation ? "border-blue-200 bg-blue-50/50" : ""}`}><span className="flex items-center justify-between gap-3"><span className="font-semibold">Yêu cầu mô tả đầu vào / đầu ra</span><input type="checkbox" checked={requireIoExplanation} onChange={e => setRequireIoExplanation(e.currentTarget.checked)} disabled={!canAdjustOptions} aria-label="Yêu cầu sinh viên lưu mô tả đầu vào và đầu ra trước khi viết code" className="size-4 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-600">Ô mô tả luôn hiển thị. Khi bật, sinh viên phải điền cả hai ô và lưu để mở vùng soạn code.</span></label>
        <label className={`block rounded-xl border p-4 ${preventPaste ? "border-blue-200 bg-blue-50/50" : ""}`}><span className="flex items-center justify-between gap-3"><span className="font-semibold">Chặn dán code</span><input type="checkbox" checked={preventPaste} onChange={e => setPreventPaste(e.currentTarget.checked)} disabled={!canAdjustOptions} aria-label="Chặn dán code trong kỳ thi" className="size-4 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-600">Khi bật, sinh viên không thể dán nội dung vào editor. Khi tắt, thao tác dán được cho phép.</span></label>
        <label className={`block rounded-xl border p-3 ${viewResults ? "border-blue-200 bg-blue-50/50" : ""}`}><span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold">Hiện kết quả sau thi</span><input type="checkbox" checked={viewResults} onChange={e => setViewResults(e.currentTarget.checked)} disabled={!canAdjustOptions} aria-label="Cho sinh viên xem kết quả sau kỳ thi" className="mt-0.5 size-4 shrink-0 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-600">{viewResults ? "Sinh viên được xem kết quả sau khi kỳ thi kết thúc." : "Kết quả được giữ lại đến khi giáo viên cho phép."}</span></label>
        <label className={`block rounded-xl border p-3 ${mode === "PRACTICE" && aiAssistanceEnabled ? "border-blue-200 bg-blue-50/50" : "bg-slate-50"}`}><span className="flex items-start justify-between gap-2"><span className="text-sm font-semibold">Bật trợ giúp AI</span><input type="checkbox" checked={mode === "PRACTICE" && aiAssistanceEnabled} disabled={!canAdjustOptions || mode !== "PRACTICE"} onChange={e => setAiAssistanceEnabled(e.currentTarget.checked)} aria-label="Cho phép trợ giúp AI trong chế độ luyện tập" className="mt-0.5 size-4 shrink-0 accent-blue-600" /></span><span className="mt-1 block text-xs leading-5 text-slate-500">{mode === "EXAM" ? "AI tắt trong chế độ Thi." : "Chỉ cho phép trong chế độ Luyện tập. Dịch vụ AI chưa được tích hợp."}</span></label>
        {isNew ? <p className="text-xs text-slate-500">Các lựa chọn sẽ được lưu khi tạo kỳ thi ở khung cấu hình.</p> : <UiButton type="button" className="w-full" onClick={() => saveOptions.mutate()} disabled={!canAdjustOptions || saveOptions.isPending}>Lưu tùy chọn</UiButton>}
        <ErrorAlert error={save.error ?? saveOptions.error} />
        {!canAdjustOptions && !isNew && <p className="text-xs text-slate-500">Các tùy chọn đã khóa vì kỳ thi kết thúc hoặc bị hủy.</p>}
      </CardContent></Card>
        </>}
      </aside>
      {!optionsCollapsed && <div className="exam-detail-resize-handle" role="separator" aria-orientation="vertical" aria-label="Kéo để thay đổi độ rộng khung tùy chọn kỳ thi" aria-valuemin={240} aria-valuemax={520} aria-valuenow={sidebarWidth} tabIndex={0} onPointerDown={beginSidebarResize} onPointerMove={moveSidebarResize} onPointerUp={endSidebarResize} onPointerCancel={endSidebarResize} onKeyDown={keyboardSidebarResize}><span /></div>}
      <main className="exam-detail-scroll"><Card><CardContent className="pt-6"><div className="mb-4 flex items-center justify-between gap-3"><h3 className="font-semibold">{isNew ? "Thông tin kỳ thi" : "Cấu hình kỳ thi"}</h3><button type="button" className="exam-options-collapse" aria-label={configCollapsed ? "Mở cấu hình kỳ thi" : "Thu gọn cấu hình kỳ thi"} title={configCollapsed ? "Mở cấu hình kỳ thi" : "Thu gọn cấu hình kỳ thi"} aria-expanded={!configCollapsed} onClick={() => setConfigCollapsed(value => !value)}>{configCollapsed ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button></div>{!configCollapsed && <form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2"><span className="block text-sm font-semibold">Tên kỳ thi</span><Input value={title} onChange={(e) => setTitle(e.currentTarget.value)} required disabled={!canEditDetails} /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Thời lượng (phút)</span><Input type="number" value={derivedDuration ?? ""} readOnly aria-readonly="true" /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Bắt đầu</span><Input type="datetime-local" value={start} onChange={(e) => setStart(e.currentTarget.value)} required disabled={!canConfigure} /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Kết thúc</span><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.currentTarget.value)} required disabled={!canEditDetails} /></label>
    </div><p className="-mt-2 text-xs text-slate-500">Thời lượng tự tính bằng thời điểm kết thúc trừ thời điểm bắt đầu.</p><label className="block space-y-2"><span className="block text-sm font-semibold">Mô tả</span><textarea className="min-h-24 w-full rounded-xl border border-input bg-white p-3 text-sm" value={description} onChange={(e) => setDescription(e.currentTarget.value)} disabled={!canEditDetails} /></label>{!isNew && <section className="space-y-3 rounded-xl border bg-slate-50/70 p-4"><h4 className="text-sm font-semibold">Lớp tham gia</h4><ErrorAlert error={classes.error ?? assigned.error ?? assignClass.error} />{(assigned.isPending || classes.isPending) ? <p className="text-sm text-slate-500" role="status">Đang tải danh sách lớp…</p> : <>{assigned.data?.length ? <div className="flex flex-wrap gap-2">{assigned.data.map(item => <span key={item.class_id} className="rounded-full border bg-white px-3 py-1.5 text-sm">{classesById.get(item.class_id) ?? item.class_id}</span>)}</div> : <p className="text-sm text-slate-500">Chưa có lớp tham gia.</p>}{exam.data?.status === "DRAFT" && (availableClasses.length ? <div className="flex flex-wrap items-end gap-2"><label className="min-w-52 flex-1 space-y-1"><span className="block text-xs font-semibold text-slate-600">Chọn lớp của bạn</span><select className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm" aria-label="Chọn lớp để gắn vào kỳ thi" value={selectedClassId} onChange={event => setSelectedClassId(event.currentTarget.value)} disabled={assignClass.isPending}><option value="">Chọn lớp</option>{availableClasses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><UiButton type="button" onClick={() => assignClass.mutate()} disabled={!selectedClassId || assignClass.isPending}>{assignClass.isPending ? "Đang gắn…" : "Gắn lớp"}</UiButton></div> : classes.data?.items.length ? <p className="text-xs text-slate-500">Tất cả lớp của bạn đã được gắn vào kỳ thi.</p> : <p className="text-xs text-slate-500">Bạn chưa có lớp nào. Tạo lớp trong mục “Lớp của tôi”, rồi quay lại gắn lớp này.</p>)}{exam.data?.status !== "DRAFT" && <p className="text-xs text-slate-500">Chỉ có thể thay đổi lớp khi kỳ thi còn là bản nháp.</p>}</>}</section>}{canEditDetails && <UiButton type="submit" disabled={save.isPending}>{isNew ? "Tạo kỳ thi" : "Lưu cấu hình"}</UiButton>}<ErrorAlert error={save.error} />{!isNew && <p className="text-sm text-slate-500">Trạng thái: {statusText[exam.data?.status ?? ""] ?? exam.data?.status}{exam.data?.status === "ONGOING" && " · Theo dõi tự cập nhật mỗi 5 giây."}</p>}</form>}</CardContent></Card>
    {!isNew && exam.data && <>
      <Card><CardContent className="space-y-4 pt-6">
        <div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Đề bài và điểm tối đa</h3><button type="button" className="exam-options-collapse" aria-label={problemsCollapsed ? "Mở phần đề bài" : "Thu gọn phần đề bài"} title={problemsCollapsed ? "Mở phần đề bài" : "Thu gọn phần đề bài"} aria-expanded={!problemsCollapsed} onClick={() => setProblemsCollapsed(value => !value)}>{problemsCollapsed ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button></div>
        {!problemsCollapsed && <>
        <label className="block space-y-2"><span className="block text-sm font-semibold">Tìm đề theo tên</span><Input placeholder="Nhập tên đề trong kho" value={problemSearch} maxLength={100} onChange={(event) => { setProblemSearch(event.currentTarget.value); setProblemPage(1); setProblemId(null); }} disabled={!canAddProblems} /></label>
        <div className="grid items-end gap-3 sm:grid-cols-3"><label className="space-y-2"><span className="block text-sm font-semibold">Đề bài</span><select className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm" value={problemId ?? ""} onChange={(e) => setProblemId(e.currentTarget.value || null)} disabled={!canAddProblems || problems.isPending || problemSearchSettling}><option value="">{problems.isPending || problemSearchSettling ? "Đang tìm đề…" : "Chọn đề"}</option>{(problems.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="space-y-2"><span className="block text-sm font-semibold">Điểm</span><Input type="number" value={maxScore} onChange={(e) => setMaxScore(e.currentTarget.value)} min={1} disabled={!canAddProblems} /></label><UiButton onClick={() => attachProblem.mutate()} disabled={!problemId || !canAddProblems || problemSearchSettling || attachProblem.isPending}>Thêm đề</UiButton></div>
        {problems.data?.items.length === 0 && <p className="text-sm text-slate-500">Không tìm thấy đề phù hợp.</p>}{problems.data && problems.data.total > 20 && <nav aria-label="Phân trang đề" className="flex items-center gap-2"><UiButton size="sm" variant="outline" disabled={problemPage <= 1} onClick={() => { setProblemPage(problemPage - 1); setProblemId(null); }}>Trang trước</UiButton><span className="text-sm">Trang {problemPage} / {Math.ceil(problems.data.total / 20)}</span><UiButton size="sm" variant="outline" disabled={problemPage >= Math.ceil(problems.data.total / 20)} onClick={() => { setProblemPage(problemPage + 1); setProblemId(null); }}>Trang sau</UiButton></nav>}{examProblems.data?.map((item) => <div key={item.problem_id} className="flex items-center justify-between"><span>{problemsById.get(item.problem_id) ?? item.problem_id} <span className="text-slate-500">· {item.max_score} điểm</span></span>{canConfigure && <UiButton size="sm" variant="ghost" disabled={removeProblem.isPending} onClick={() => removeProblem.mutate(item.problem_id)}>Gỡ</UiButton>}</div>)}<ErrorAlert error={problems.error ?? attachedProblems.error ?? attachProblem.error ?? removeProblem.error} />
        </>}
      </CardContent></Card>
      <Card><CardContent className="space-y-5 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Sinh viên tham gia</h3><p className="text-sm text-slate-500">Tình trạng từng đề tự cập nhật mỗi 5 giây.</p></div>{observation.data && <span className="text-xs text-slate-500">{observation.data.total} sinh viên</span>}</div>
        <ErrorAlert error={observation.error} />
        {observation.isPending && <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải danh sách sinh viên" />}
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-500" aria-label="Chú giải trạng thái đề">{[
          ["bg-slate-200", "Chưa mở"], ["bg-amber-300", "Đã mở"], ["bg-rose-500", "Đã chấm, 0 điểm"], ["bg-emerald-200", "Có điểm, chưa tối đa"], ["bg-emerald-600", "Đạt điểm tối đa"],
        ].map(([color, label]) => <span key={label} className="inline-flex items-center gap-2"><i className={`size-3 rounded-sm ${color}`} />{label}</span>)}</div>
        {observation.data && <div className="grid gap-4 lg:grid-cols-2">{observation.data.items.map(item => {
          const latestActivity = item.latest_activity_at ?? item.completed_at ?? item.started_at;
          const participation = participationDisplay(item.participation_status, item.started_at, exam.data.end_time);
          const initials = item.full_name.split(/\s+/).map(part => part[0]).slice(-2).join("").toUpperCase();
          const openStudent = () => { const ids = item.problem_progress.map(problem => problem.problem_id); const preferred = lastSelectedProblemId.current; const chosen = preferred && ids.includes(preferred) ? preferred : ids[0] ?? null; setSelectedProblemId(chosen); if (chosen) lastSelectedProblemId.current = chosen; setSelectedStudentId(item.student_id); };
          return <article key={item.student_id} role="button" tabIndex={0} aria-label={`Mở thông tin ${item.full_name}`} className="cursor-pointer rounded-2xl border bg-card p-4 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5" onClick={openStudent} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openStudent(); } }}>
            <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-sm font-bold text-white">{initials}</div><div className="min-w-0"><h4 className="truncate font-semibold">{item.full_name}</h4><p className="text-sm text-muted-foreground">{latestActivity ? new Date(latestActivity).toLocaleString("vi-VN") : "Chưa vào"}</p></div></div><span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${participation.className}`}>{participation.label}</span></div>
            <div className="mt-4 overflow-x-auto pb-1"><div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(item.problem_progress.length, 1)}, minmax(72px, 1fr))`, minWidth: `${Math.max(item.problem_progress.length * 78, 180)}px` }}>{item.problem_progress.map((progress, index) => {
              const visual = examProblemCell(progress);
              const problemTitle = problemsById.get(progress.problem_id) ?? `Đề ${index + 1}`;
              const judgedTime = progress.judged_at ? ` · chấm lúc ${new Date(progress.judged_at).toLocaleString("vi-VN")}` : "";
              return <button type="button" key={progress.problem_id} title={`${problemTitle}: ${visual.state}${progress.latest_score == null ? "" : ` · ${progress.latest_score}/${progress.max_score} điểm`}${judgedTime}`} className={`flex min-h-14 flex-col justify-center rounded-lg border px-2 py-1.5 text-center transition hover:ring-2 hover:ring-blue-500 ${visual.className}`} onClick={event => { event.stopPropagation(); lastSelectedProblemId.current = progress.problem_id; setSelectedProblemId(progress.problem_id); setSelectedStudentId(item.student_id); }}><span className="truncate text-[11px] font-medium">Bài {index + 1}</span><span className="text-xs font-bold tabular-nums">{visual.value}</span></button>;
            })}</div></div>
            <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground"><span>▶ {item.run_count} lượt chạy</span><span>{item.signal_count} tín hiệu</span><span>{item.submitted_problem_count}/{item.problem_progress.length} bài đã nộp</span></div>
          </article>;
        })}</div>}
        {observation.data?.items.length === 0 && <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Chưa có sinh viên tham gia kỳ thi.</p>}
        {!!observation.data && observation.data.total > observationPageSize && <nav aria-label="Phân trang sinh viên" className="flex items-center gap-2"><UiButton size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</UiButton><span className="text-sm">Trang {page} / {Math.ceil(observation.data.total / observationPageSize)}</span><UiButton size="sm" variant="outline" disabled={page >= Math.ceil(observation.data.total / observationPageSize)} onClick={() => setPage(page + 1)}>Trang sau</UiButton></nav>}
      </CardContent></Card>
      {selectedStudentId && observation.data && <ExamStudentDialog
        student={observation.data.items.find(item => item.student_id === selectedStudentId) ?? null}
        examTitle={exam.data.title}
        examEndTime={exam.data.end_time}
        problemCount={examProblems.data?.length ?? 0}
        problemProgress={observation.data.items.find(item => item.student_id === selectedStudentId)?.problem_progress ?? []}
        selectedProblemId={selectedProblemId}
        onSelectProblem={id => { lastSelectedProblemId.current = id; setSelectedProblemId(id); }}
        examId={examId!}
        problems={examProblems.data ?? []}
        problemTitles={problemsById}
        focus={examFocus.data?.items.find(item => item.student_id === selectedStudentId) ?? null}
        focusError={examFocus.error}
        stats={examStatistics.data?.students.find(item => item.student_id === selectedStudentId) ?? null}
        observeFocusEvents={exam.data?.observe_focus_events ?? false}
        requireIoExplanation={exam.data?.require_io_explanation ?? false}
        scoreUnit={examStatistics.data?.score.unit ?? "POINTS"}
        onClose={() => setSelectedStudentId(null)}
        onMove={id => setSelectedStudentId(id)}
        students={observation.data.items}
      />}
    </>}
      </main>
    </div>}
  </div>;
}

function ExamStudentDialog({
  student, examTitle, examEndTime, problemCount, problemProgress, selectedProblemId, onSelectProblem, examId, problems, problemTitles, focus, focusError, stats, scoreUnit, observeFocusEvents, requireIoExplanation, onClose, onMove, students,
}: {
  student: Schemas["ExamObservationItem"] | null;
  examTitle: string;
  examEndTime: string;
  problemCount: number;
  problemProgress: Schemas["ExamProblemProgress"][];
  selectedProblemId: string | null;
  onSelectProblem: (problemId: string) => void;
  examId: string;
  problems: Array<{ problem_id: string; order_index: number; max_score: number }>;
  problemTitles: Map<string | undefined, string>;
  focus: ExamFocusLog["items"][number] | null;
  focusError: unknown;
  stats: Schemas["StudentStatistics"] | null;
  scoreUnit: string;
  observeFocusEvents: boolean;
  requireIoExplanation: boolean;
  onClose: () => void;
  onMove: (studentId: string) => void;
  students: Schemas["ExamObservationItem"][];
}) {
  const problemDetail = useQuery({
    queryKey: ["t", "exam-student-problem", examId, student?.student_id, selectedProblemId],
    queryFn: async () => {
      const read = () => rawJson<ExamStudentProblemDetail>(`/api/v1/exams/${examId}/students/${student!.student_id}/problems/${selectedProblemId}/detail`, { auth: true });
      try { return await read(); } catch (error) {
        if (!(error instanceof ApiError && error.status === 401 && await refreshAccessToken())) throw error;
        return read();
      }
    },
    enabled: !!student && !!selectedProblemId,
    refetchInterval: 5000,
  });
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  if (!student) return null;
  const participation = participationDisplay(student.participation_status, student.started_at, examEndTime);
  const events = focus?.events ?? [];
  const exits = events.filter(event => event.kind === "FULLSCREEN_EXIT").length;
  const lefts = events.filter(event => event.kind === "WINDOW_LEFT").length;
  const index = students.findIndex(item => item.student_id === student.student_id);
  const move = (offset: number) => {
    const next = students[index + offset];
    if (next) onMove(next.student_id);
  };
  const submitted = Math.min(student.submitted_problem_count, problemCount);
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="exam-student-title" className="mx-auto my-2 w-full max-w-6xl overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:my-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-7">
        <div className="flex min-w-0 items-center gap-3"><div className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 font-bold text-white">{student.full_name.split(/\s+/).map(part => part[0]).slice(-2).join("")}</div><div className="min-w-0"><h2 id="exam-student-title" className="truncate text-xl font-bold">{student.full_name}</h2><p className="text-sm text-slate-500">@{student.username} · {participation.label}</p></div></div>
        <div className="flex items-center gap-2"><button type="button" className="grid size-10 place-items-center rounded-lg border hover:bg-slate-50 disabled:opacity-40" aria-label="Sinh viên trước" disabled={index <= 0} onClick={() => move(-1)}><ChevronLeft size={18} /></button><button type="button" className="grid size-10 place-items-center rounded-lg border hover:bg-slate-50 disabled:opacity-40" aria-label="Sinh viên sau" disabled={index < 0 || index >= students.length - 1} onClick={() => move(1)}><ChevronRight size={18} /></button><button type="button" className="grid size-10 place-items-center rounded-lg border hover:bg-slate-50" aria-label="Đóng hồ sơ sinh viên" onClick={onClose}><X size={18} /></button></div>
      </header>
      <div className="space-y-5 p-4 sm:p-7">
        <div className="flex flex-wrap gap-2 text-xs font-semibold"><span className="rounded-full bg-blue-50 px-3 py-1.5 text-blue-700">{examTitle} · {participation.label}</span><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">Đã nộp {student.submitted_problem_count}/{problemCount} bài</span><span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700">{student.current_session?.run_count ?? stats?.run_count ?? 0} lượt chạy gần nhất</span><span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700">{exits} lần thoát toàn màn hình</span></div>
        <div className={`grid gap-3 sm:grid-cols-2 ${observeFocusEvents && requireIoExplanation ? "xl:grid-cols-5" : observeFocusEvents || requireIoExplanation ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          <div className="rounded-2xl border bg-slate-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Điểm hiện tại</p><p className="mt-2 text-xl font-bold">{stats?.score == null ? "Chưa chấm" : `${stats.score} ${scoreUnit === "POINTS" ? "điểm" : "%"}`}</p></div>
          <div className="rounded-2xl border bg-slate-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Đề đã nộp</p><p className="mt-2 text-xl font-bold">{submitted}/{problemCount}</p></div>
          <div className="rounded-2xl border bg-slate-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Lượt chạy</p><p className="mt-2 text-xl font-bold">{stats?.run_count ?? student.current_session?.run_count ?? 0}</p></div>
          {observeFocusEvents && <div className="rounded-2xl border border-rose-100 bg-rose-50/70 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-rose-700">Rời cửa sổ / toàn màn hình</p><p className="mt-2 text-xl font-bold text-rose-800">{lefts} / {exits}</p></div>}
          {requireIoExplanation && <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Lần lưu mô tả đầu vào / đầu ra</p><p className="mt-2 text-xl font-bold text-indigo-900">{student.io_description_save_count}</p></div>}
        </div>
        <section className="space-y-3 rounded-2xl border p-4 sm:p-5"><div><h3 className="font-bold">Bài cần xem</h3><p className="text-sm text-slate-500">Chọn bài để xem dấu vết và lần chạy gần nhất của sinh viên.</p></div><div className="flex gap-2 overflow-x-auto pb-1">{problems.map(problem => {
          const progress = problemProgress.find(item => item.problem_id === problem.problem_id);
          const visual = progress ? examProblemCell(progress) : { className: "border-slate-200 bg-slate-100 text-slate-500", value: "—", state: "Chưa mở" };
          const selected = selectedProblemId === problem.problem_id;
          return <button key={problem.problem_id} type="button" onClick={() => onSelectProblem(problem.problem_id)} className={`min-w-40 rounded-xl border p-3 text-left transition ${visual.className} ${selected ? "ring-2 ring-blue-600 ring-offset-2" : "hover:brightness-95"}`}><span className="block text-xs font-semibold">Bài {problem.order_index + 1}</span><span className="mt-1 block truncate text-sm font-bold">{problemTitles.get(problem.problem_id) ?? `Bài ${problem.order_index + 1}`}</span><span className="mt-1 block text-xs">{visual.value}</span></button>;
        })}</div></section>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,.85fr)]">
          <section className="rounded-2xl border p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Dòng thời gian · {selectedProblemId ? problemTitles.get(selectedProblemId) ?? "Bài đã chọn" : "Chọn bài"}</h3><span className="text-xs text-slate-500">Tự cập nhật mỗi 5 giây</span></div><ErrorAlert error={problemDetail.error ?? focusError} />{problemDetail.isPending && <p role="status" className="py-5 text-sm text-slate-500">Đang tải dấu vết bài này…</p>}{problemDetail.data && <><div className="relative mt-6 h-3 rounded-full bg-slate-100"><div className="absolute inset-y-0 left-0 w-full rounded-full bg-gradient-to-r from-blue-500 to-indigo-500 opacity-30" />{problemDetail.data.timeline.map((event, eventIndex) => <span key={event.id} title={`${traceEventLabels[event.event_type] ?? event.event_type} · ${new Date(event.occurred_at).toLocaleString("vi-VN")}`} className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white ${event.event_type.includes("RUN") ? "bg-amber-500" : event.event_type.includes("SUBMISSION") ? "bg-emerald-600" : event.event_type.includes("ERROR") ? "bg-rose-500" : "bg-blue-600"}`} style={{ left: `${problemDetail.data.timeline.length <= 1 ? 50 : eventIndex / (problemDetail.data.timeline.length - 1) * 100}%` }} />)}</div><div className="mt-4 max-h-56 space-y-2 overflow-y-auto pr-1">{problemDetail.data.timeline.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Chưa có dấu vết cho bài này.</p>}{[...problemDetail.data.timeline].reverse().map(event => <div key={event.id} className="flex items-start gap-3 rounded-xl border border-slate-100 p-3"><span className={`mt-1 size-2.5 shrink-0 rounded-full ${event.event_type.includes("ERROR") ? "bg-rose-500" : event.event_type.includes("RUN") ? "bg-amber-500" : event.event_type.includes("SUBMISSION") ? "bg-emerald-600" : "bg-blue-600"}`} /><div><p className="text-sm font-medium">{traceEventLabels[event.event_type] ?? event.event_type.replaceAll("_", " ")}</p><p className="text-xs text-slate-500">{new Date(event.occurred_at).toLocaleString("vi-VN")}</p></div></div>)}</div></>}</section>
          <ExamRunTabs
            examId={examId}
            studentId={student.student_id}
            problemId={selectedProblemId ?? ""}
            runs={problemDetail.data?.runs ?? []}
            latestRun={problemDetail.data?.latest_run ?? null}
            latestSubmission={problemDetail.data?.latest_submission ?? null}
            inputDescription={problemDetail.data?.input_description ?? ""}
            outputDescription={problemDetail.data?.output_description ?? ""}
            isPending={problemDetail.isPending}
            error={problemDetail.error}
          />
          <aside className="space-y-4"><div className="rounded-2xl border p-4 sm:p-5"><h3 className="font-bold">Thông tin làm bài</h3><dl className="mt-4 space-y-3 text-sm"><div className="flex justify-between gap-3"><dt className="text-slate-500">Trạng thái</dt><dd className="font-medium">{participation.label}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Phiên hiện tại</dt><dd className="font-medium">{student.current_session ? "Đang có phiên" : "Không có phiên mở"}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Tín hiệu khách quan</dt><dd className="font-medium">{student.signal_count}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Bài đã nộp</dt><dd className="font-medium">{student.submitted_problem_count} / {problemCount}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Lần rời cửa sổ</dt><dd className="font-medium">{lefts}</dd></div><div className="flex justify-between gap-3"><dt className="text-slate-500">Thoát toàn màn hình</dt><dd className="font-medium">{exits}</dd></div></dl></div>{student.current_session && <div className="rounded-2xl border p-4"><Annotations studentId={student.student_id} sessionId={student.current_session.id} /></div>}<div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><p className="font-semibold">Cần xem xét theo bối cảnh</p><p className="mt-1 text-amber-900/80">Dấu chuyển cửa sổ hoặc thông báo hệ thống không tự kết luận vi phạm. Mốc thiết bị có thể khác giờ máy chủ.</p></div></aside>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"><p className="text-xs text-slate-500">Dữ liệu kỳ thi · {stats?.submission_count ?? 0} bài nộp ghi nhận</p><button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700" onClick={onClose}>Đóng hồ sơ</button></footer>
      </div>
    </section>
  </div>;
}

function ExamRunTabs({
  examId, studentId, problemId, runs, latestRun, latestSubmission, inputDescription,
  outputDescription, isPending, error,
}: {
  examId: string;
  studentId: string;
  problemId: string;
  runs: ExamRunSummary[];
  latestRun: ExamRunDetail | null;
  latestSubmission: ExamStudentProblemDetail["latest_submission"];
  inputDescription: string;
  outputDescription: string;
  isPending: boolean;
  error: unknown;
}) {
  const [tab, setTab] = useState<"work" | "runs">("work");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(latestRun?.id ?? null);
  useEffect(() => { setSelectedRunId(latestRun?.id ?? null); }, [examId, studentId, problemId, latestRun?.id]);
  const activeRunId = selectedRunId ?? latestRun?.id ?? null;
  const showingLatest = !activeRunId || activeRunId === latestRun?.id;
  const historicalRun = useQuery({
    queryKey: ["t", "exam-student-run", examId, studentId, problemId, activeRunId],
    queryFn: async () => {
      const read = () => rawJson<ExamRunDetail>(`/api/v1/exams/${examId}/students/${studentId}/problems/${problemId}/runs/${activeRunId}`, { auth: true });
      try { return await read(); } catch (requestError) {
        if (!(requestError instanceof ApiError && requestError.status === 401 && await refreshAccessToken())) throw requestError;
        return read();
      }
    },
    enabled: tab === "runs" && !!activeRunId && !showingLatest,
  });
  const run = showingLatest ? latestRun : historicalRun.data ?? null;
  const orderedRuns = [...runs].reverse();

  return <section className="space-y-4 rounded-2xl border p-4 sm:p-5 lg:col-span-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex rounded-xl border bg-slate-50 p-1" role="tablist" aria-label="Nội dung bài của sinh viên">
        <button type="button" role="tab" aria-selected={tab === "work"} onClick={() => setTab("work")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "work" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}>Bài làm</button>
        <button type="button" role="tab" aria-selected={tab === "runs"} onClick={() => setTab("runs")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "runs" ? "bg-white text-blue-700 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}>Các lần chạy {runs.length}</button>
      </div>
      {tab === "work" && latestRun && <span className="text-xs text-slate-500">Chạy gần nhất · {new Date(latestRun.created_at).toLocaleString("vi-VN")}</span>}
    </div>
    <ErrorAlert error={error ?? historicalRun.error} />
    {isPending && <p className="py-4 text-sm text-slate-500">Đang tải bài làm…</p>}
    {tab === "runs" && <>
      {runs.length === 0 && !isPending && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Bài này chưa có lần chạy thử.</p>}
      {runs.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Chọn một lần chạy">{orderedRuns.map((item, index) => {
        const active = item.id === activeRunId;
        return <button type="button" key={item.id} onClick={() => setSelectedRunId(item.id)} className={`min-w-40 rounded-xl border p-3 text-left transition ${active ? "border-blue-300 bg-blue-50 ring-1 ring-blue-400" : "hover:bg-slate-50"}`}><span className="block text-xs font-semibold">Lần {runs.length - index}</span><span className="mt-1 block text-sm font-medium">{item.verdict ?? item.status}</span><span className="mt-1 block text-xs text-slate-500">{new Date(item.created_at).toLocaleString("vi-VN")}</span></button>;
      })}</div>}
      {!showingLatest && historicalRun.isPending && <p className="text-sm text-slate-500" role="status">Đang tải code và kết quả lần chạy…</p>}
    </>}
    {run && (tab === "work" || tab === "runs") && <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div><div className="mb-2 flex items-center justify-between gap-2"><p className="text-sm font-semibold">Code tại lần chạy</p><span className="text-xs text-slate-500">{new Date(run.created_at).toLocaleString("vi-VN")}</span></div><pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-950 p-4 text-xs text-slate-100">{run.source_code ?? "Không còn nội dung snapshot code."}</pre></div>
      <div className="space-y-3"><div className="grid gap-2 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Kết quả chạy</p><p className="mt-1 font-semibold">{run.verdict ?? run.status}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Thời gian</p><p className="mt-1 font-semibold">{run.execution_time_ms ?? "—"} ms</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Bộ nhớ</p><p className="mt-1 font-semibold">{run.execution_memory_kb ?? "—"} KB</p></div></div>
        <div className="grid gap-3 sm:grid-cols-2"><div><p className="mb-1 text-sm font-semibold">Input đã chạy</p><pre className="max-h-36 min-h-16 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs">{String(run.testcase_results.input ?? "")}</pre></div><div><p className="mb-1 text-sm font-semibold">Output thực tế</p><pre className="max-h-36 min-h-16 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs">{String(run.testcase_results.stdout ?? "")}</pre></div></div>
        {showingLatest && <div className="grid gap-3 sm:grid-cols-2"><div><p className="mb-1 text-sm font-semibold">Đầu vào học sinh mô tả</p><pre className="max-h-36 min-h-16 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs">{inputDescription}</pre></div><div><p className="mb-1 text-sm font-semibold">Đầu ra học sinh dự kiến</p><pre className="max-h-36 min-h-16 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs">{outputDescription}</pre></div></div>}
        {Boolean(run.testcase_results.stderr || run.testcase_results.compile_error_message || run.testcase_results.runtime_error_message) && <div><p className="mb-1 text-sm font-semibold">Lỗi / stderr</p><pre className="max-h-36 overflow-auto whitespace-pre-wrap rounded-xl bg-rose-50 p-3 text-xs text-rose-900">{String(run.testcase_results.compile_error_message ?? run.testcase_results.runtime_error_message ?? run.testcase_results.stderr)}</pre></div>}
        {tab === "work" && <div className="rounded-xl border p-3"><p className="text-sm font-semibold">Test của bài nộp gần nhất</p>{latestSubmission ? <p className="mt-1 text-sm">{latestSubmission.passed_count ?? 0}/{latestSubmission.total_count ?? latestSubmission.testcases.length} test đạt · {latestSubmission.score ?? "Chưa có điểm"}{latestSubmission.score == null ? "" : " điểm"} · {latestSubmission.verdict ?? latestSubmission.status}</p> : <p className="mt-1 text-sm text-slate-500">Chưa có bài nộp được chấm.</p>}</div>}
      </div>
    </div>}
    {tab === "work" && !isPending && !latestRun && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Bài này chưa có lần chạy thử.</p>}
  </section>;
}
