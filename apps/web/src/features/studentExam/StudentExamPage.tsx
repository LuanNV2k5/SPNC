import { activateExamFocus } from "./ExamFocusGuard";
import { LoaderCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError } from "../../api/errors";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { useAuth } from "../auth/AuthContext";
import { Workspace } from "../practice/Workspace";
import { recoverSession } from "../practice/practiceApi";
import { getTraceStore } from "../practice/traceStore";
import { participantDeadline } from "./deadline";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { findExam, getParticipation, startParticipation, listExamProblems, startExamSession, finalizeExam } from "./studentExamApi";

export function StudentExamPage() {
  const { examId = "", problemId } = useParams();
  const currentProblem = useRef(problemId);
  currentProblem.current = problemId;
  const { user } = useAuth();
  const qc = useQueryClient();
  const [language, setLanguage] = useState<string | null>(null);
  const [session, setSession] = useState<Awaited<ReturnType<typeof startExamSession>> | null>(null);
  const [sessionContent, setSessionContent] = useState("");
  const [sessionRecovered, setSessionRecovered] = useState(false);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [enteringFullscreen, setEnteringFullscreen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const exam = useQuery({ queryKey: ["student-exam", examId], queryFn: () => findExam(examId), refetchInterval: 5000 });
  const participation = useQuery({ queryKey: ["student-exam-participation", examId], queryFn: () => getParticipation(examId), retry: false });
  const participationMissing = participation.error instanceof ApiError && participation.error.status === 404;
  const active = participation.data?.status === "IN_PROGRESS";
  const problems = useQuery({ queryKey: ["student-exam-problems", examId], queryFn: () => listExamProblems(examId), enabled: active });
  const selected = problems.data?.items.find((item) => item.id === problemId);
  const selectedSession = session?.problem_id === selected?.id ? session : null;
  const start = useMutation({ mutationFn: () => startParticipation(examId), onSuccess: () => qc.invalidateQueries({ queryKey: ["student-exam-participation", examId] }) });
  const finalize = useMutation({ mutationFn: () => finalizeExam(examId), onSuccess: async () => { setSession(null); await Promise.all([qc.invalidateQueries({ queryKey: ["student-exam-participation", examId] }), qc.invalidateQueries({ queryKey: ["student-exam-problems", examId] })]); } });
  const deadline = exam.data ? participantDeadline(exam.data) : null;
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  useEffect(() => { if (active && user && exam.data) activateExamFocus(user.id, examId, { requireFullscreen: exam.data.fullscreen_required, observeFocusEvents: exam.data.observe_focus_events }); }, [active, user, examId, exam.data?.fullscreen_required, exam.data?.observe_focus_events]);
  const remaining = deadline == null ? null : Math.max(0, Math.floor((deadline - now) / 1000));
  const canResumeExpired = participation.data?.status === "EXPIRED" && Boolean(exam.data && now >= Date.parse(exam.data.start_time) && now < Date.parse(exam.data.end_time) && ["SCHEDULED", "ONGOING"].includes(exam.data.status));
  const beginParticipation = () => {
    setEntryError(null);
    if (!exam.data?.fullscreen_required) {
      start.mutate();
      return;
    }
    if (document.fullscreenElement) {
      start.mutate();
      return;
    }
    const requestFullscreen = document.documentElement.requestFullscreen;
    if (!requestFullscreen) {
      setEntryError("Trình duyệt này không hỗ trợ chế độ toàn màn hình. Hãy mở kỳ thi bằng trình duyệt khác.");
      return;
    }
    // Invoke Fullscreen API synchronously from the click handler so browser user-activation is preserved.
    setEnteringFullscreen(true);
    void requestFullscreen.call(document.documentElement)
      .then(() => start.mutate())
      .catch(() => setEntryError("Không mở được toàn màn hình. Hãy cho phép toàn màn hình trong trình duyệt rồi bấm bắt đầu lại."))
      .finally(() => setEnteringFullscreen(false));
  };

  const openProblem = async (id: string) => {
    if (!participation.data || !problems.data) return;
    const problem = problems.data.items.find((item) => item.id === id);
    const chosen = language && problem?.supported_languages.includes(language) ? language : problem?.supported_languages[0];
    if (!chosen) return;
    setLanguage(chosen);
    setSessionError(null);
    try {
      const opened = await startExamSession(participation.data.id, id, chosen);
      const draft = await (await getTraceStore()).getDraft(opened.id);
      let content = draft?.content ?? "";
      let recovered = false;
      if (!draft) {
        const saved = await recoverSession(opened.id);
        content = saved.source_code;
        recovered = saved.source !== "EMPTY";
      }
      if (currentProblem.current !== id) return;
      setSessionContent(content);
      setSessionRecovered(recovered);
      setSession(opened);
    } catch (error) {
      if (currentProblem.current !== id) return;
      setSessionError(error);
      await qc.invalidateQueries({ queryKey: ["student-exam-participation", examId] });
    }
  };

  if (exam.isPending || participation.isPending) return <div className="flex justify-center py-20" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  return (
    <div className="space-y-4">
      {!selectedSession && <Button asChild variant="ghost" size="sm"><Link to="/student/exams">Danh sách kỳ thi</Link></Button>}
      <ErrorAlert error={exam.error ?? (participationMissing ? null : participation.error)} />
      {(exam.error || (participation.error && !participationMissing)) && <Button variant="outline" onClick={() => { if (exam.error) void exam.refetch(); if (participation.error && !participationMissing) void participation.refetch(); }}>Thử tải lại kỳ thi</Button>}
      {!exam.data ? !exam.error && <Card><CardContent className="pt-6">Kỳ thi không tồn tại hoặc không còn được cấp cho tài khoản.</CardContent></Card> : <>
        {!selectedSession && <Card><CardContent className="space-y-4 pt-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-slate-500">KỲ THI</p><h2 className="text-2xl font-bold">{exam.data.title}</h2>{exam.data.description && <p className="mt-2">{exam.data.description}</p>}<p className="mt-3 text-sm text-slate-500">{new Date(exam.data.start_time).toLocaleString("vi-VN")} – {new Date(exam.data.end_time).toLocaleString("vi-VN")}</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-violet-50 px-3 py-1 text-xs font-semibold text-violet-700">{exam.data.mode === "PRACTICE" ? "Luyện tập" : "Thi"}</span><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{exam.data.status}</span></div></div>
          {exam.data.mode === "PRACTICE" && exam.data.ai_assistance_enabled && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Trợ giúp AI đang bật cho kỳ Luyện tập này. AI chỉ gợi ý, không đưa đáp án; hội thoại được lưu theo phiên làm bài.</p>}
          {active && <div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Đang làm</span>{remaining !== null && <p className="text-sm">Thời gian còn lại (ước tính): {Math.floor(remaining / 3600).toString().padStart(2, "0")}:{Math.floor((remaining % 3600) / 60).toString().padStart(2, "0")}:{(remaining % 60).toString().padStart(2, "0")}</p>}</div>}
          {!active && <p className="text-sm text-slate-500">{exam.data.observe_focus_events ? "Hệ thống ghi nhận các mốc quan sát đã bật trong tùy chọn kỳ thi để giáo viên xem lại." : "Kỳ thi này không bật ghi nhận dấu vết cửa sổ và điều hướng."}</p>}
          {!active && !participation.data && (!participation.error || participationMissing) && <Button onClick={beginParticipation} disabled={start.isPending || enteringFullscreen || exam.data.status === "CANCELLED" || exam.data.status === "ENDED"}>{enteringFullscreen ? "Đang mở toàn màn hình…" : "Bắt đầu kỳ thi"}</Button>}
          {canResumeExpired && <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-slate-600">Kỳ thi vẫn trong thời gian giáo viên cài đặt. Bạn có thể tiếp tục làm bài.</p><Button onClick={beginParticipation} disabled={start.isPending || enteringFullscreen}>{enteringFullscreen ? "Đang mở toàn màn hình…" : "Tiếp tục làm bài"}</Button></div>}
          {entryError && <p className="text-sm text-red-700" role="alert">{entryError}</p>}
          {!active && participation.data && !canResumeExpired && <p className="text-slate-500">Trạng thái tham gia: {participation.data.status}</p>}
          {active && <Button variant="destructive" onClick={() => { if (window.confirm("Kết thúc kỳ thi? Các phiên đang mở sẽ kết thúc; không tạo bài nộp tự động.")) finalize.mutate(); }} disabled={finalize.isPending}>Kết thúc kỳ thi</Button>}
          <ErrorAlert error={start.error ?? finalize.error} />
        </CardContent></Card>}
        {active && !selectedSession && <>
          <div className="flex flex-wrap items-start justify-between gap-3"><ErrorAlert error={problems.error} />{problems.error && <Button variant="outline" onClick={() => void problems.refetch()}>Tải lại đề</Button>}</div>
          {problems.isPending && <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải đề" />}
          {!problemId && problems.data?.items.map((problem) => <Card key={problem.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6"><div><p className="font-semibold">{problem.order_index}. {problem.title}</p><p className="text-sm text-slate-500">Tối đa {problem.max_score} điểm · {problem.time_limit_ms} ms · {problem.memory_limit_mb} MB</p></div><Button asChild variant="outline"><Link to={`/student/exams/${examId}/problems/${problem.id}`} onClick={() => { setSession(null); setSessionContent(""); setSessionRecovered(false); }}>Mở bài</Link></Button></CardContent></Card>)}
          {problemId && !problems.isPending && !selected && <Card><CardContent className="space-y-4 pt-6"><p>Không tìm thấy đề trong kỳ thi này.</p><Button asChild variant="outline"><Link to={`/student/exams/${examId}`}>Quay lại danh sách đề</Link></Button></CardContent></Card>}
          {problemId && selected && <Card><CardContent className="space-y-4 pt-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-slate-500">Bài {selected.order_index} · {exam.data.title}</p><h3 className="text-xl font-bold">{selected.title}</h3></div><Button asChild variant="ghost"><Link to={`/student/exams/${examId}`} onClick={() => { setSession(null); setSessionContent(""); setSessionRecovered(false); }}>← Danh sách đề</Link></Button></div>
            <ErrorAlert error={sessionError} />
            {!selectedSession && <div className="flex flex-wrap items-center gap-3"><label htmlFor="exam-language" className="text-sm font-semibold">Ngôn ngữ</label><select id="exam-language" className="h-10 rounded-lg border border-input bg-white px-3 text-sm" value={language ?? selected.supported_languages[0] ?? ""} onChange={(event) => setLanguage(event.currentTarget.value)}>{selected.supported_languages.map((item) => <option value={item} key={item}>{item}</option>)}</select><Button onClick={() => void openProblem(selected.id)}>Bắt đầu làm đề</Button></div>}
          </CardContent></Card>}
        </>}
        {selectedSession && selected && user && <div className="student-exam-workspace-page">
          <header className="student-exam-workspace-header"><Button asChild size="sm" variant="outline"><Link to={`/student/exams/${examId}`} onClick={() => { setSession(null); setSessionContent(""); setSessionRecovered(false); }}>← Danh sách đề</Link></Button><div className="min-w-0 flex-1"><p className="truncate text-xs text-slate-500">{exam.data.title} · Bài {selected.order_index}</p><p className="truncate text-sm font-semibold">{selected.title}</p></div>{remaining !== null && <span className="shrink-0 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">Còn {Math.floor(remaining / 60)}:{(remaining % 60).toString().padStart(2, "0")}</span>}<Button size="sm" variant="destructive" onClick={() => { if (window.confirm("Kết thúc kỳ thi? Các phiên đang mở sẽ kết thúc; không tạo bài nộp tự động.")) finalize.mutate(); }} disabled={finalize.isPending}>Kết thúc</Button></header>
          <ErrorAlert error={sessionError} />
          <Workspace key={selectedSession.id} session={selectedSession} userId={user.id} initialContent={sessionContent} requireIoExplanation={selected.require_io_explanation || Boolean(exam.data.require_io_explanation)} preventPaste={exam.data.prevent_paste} aiTutorEnabled={exam.data.mode === "PRACTICE" && exam.data.ai_assistance_enabled} problemContent={<div className="student-exam-problem-content"><p className="whitespace-pre-wrap">{selected.description}</p>{selected.input_format && <div><h4>Dữ liệu vào</h4><p className="whitespace-pre-wrap">{selected.input_format}</p></div>}{selected.output_format && <div><h4>Dữ liệu ra</h4><p className="whitespace-pre-wrap">{selected.output_format}</p></div>}{selected.constraints && <div><h4>Ràng buộc</h4><p className="whitespace-pre-wrap">{selected.constraints}</p></div>}{selected.samples.map(sample => <div key={sample.order_index} className="grid gap-2 sm:grid-cols-2"><div><h4>Input mẫu</h4><pre>{sample.input_data}</pre></div><div><h4>Output mẫu</h4><pre>{sample.expected_output}</pre></div></div>)}</div>} onReady={() => undefined} recovered={sessionRecovered} onClosed={() => setSession(null)} />
        </div>}
      </>}
    </div>
  );
}
