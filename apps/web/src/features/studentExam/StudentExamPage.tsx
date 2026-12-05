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
  const [readySessionId, setReadySessionId] = useState<string | null>(null);
  const [sessionRecovered, setSessionRecovered] = useState(false);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [now, setNow] = useState(Date.now());
  const exam = useQuery({ queryKey: ["student-exam", examId], queryFn: () => findExam(examId) });
  const participation = useQuery({ queryKey: ["student-exam-participation", examId], queryFn: () => getParticipation(examId), retry: false });
  const participationMissing = participation.error instanceof ApiError && participation.error.status === 404;
  const active = participation.data?.status === "IN_PROGRESS";
  const problems = useQuery({ queryKey: ["student-exam-problems", examId], queryFn: () => listExamProblems(examId), enabled: active });
  const selected = problems.data?.items.find((item) => item.id === problemId);
  const selectedSession = session?.problem_id === selected?.id ? session : null;
  const start = useMutation({ mutationFn: () => startParticipation(examId), onSuccess: () => qc.invalidateQueries({ queryKey: ["student-exam-participation", examId] }) });
  const finalize = useMutation({ mutationFn: () => finalizeExam(examId), onSuccess: async () => { setSession(null); await Promise.all([qc.invalidateQueries({ queryKey: ["student-exam-participation", examId] }), qc.invalidateQueries({ queryKey: ["student-exam-problems", examId] })]); } });
  const deadline = exam.data && participation.data ? participantDeadline(exam.data, participation.data) : null;
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const remaining = deadline == null ? null : Math.max(0, Math.floor((deadline - now) / 1000));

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
      <Button asChild variant="ghost" size="sm"><Link to="/student/exams">Danh sách kỳ thi</Link></Button>
      <ErrorAlert error={exam.error ?? (participationMissing ? null : participation.error)} />
      {(exam.error || (participation.error && !participationMissing)) && <Button variant="outline" onClick={() => { if (exam.error) void exam.refetch(); if (participation.error && !participationMissing) void participation.refetch(); }}>Thử tải lại kỳ thi</Button>}
      {!exam.data ? !exam.error && <Card><CardContent className="pt-6">Kỳ thi không tồn tại hoặc không còn được cấp cho tài khoản.</CardContent></Card> : <>
        <Card><CardContent className="space-y-4 pt-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-slate-500">KỲ THI</p><h2 className="text-2xl font-bold">{exam.data.title}</h2>{exam.data.description && <p className="mt-2">{exam.data.description}</p>}<p className="mt-3 text-sm text-slate-500">{new Date(exam.data.start_time).toLocaleString("vi-VN")} – {new Date(exam.data.end_time).toLocaleString("vi-VN")}</p></div><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{exam.data.status}</span></div>
          {active && <div className="flex flex-wrap items-center gap-3"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Đang làm</span>{remaining !== null && <p className="text-sm">Thời gian còn lại (ước tính): {Math.floor(remaining / 3600).toString().padStart(2, "0")}:{Math.floor((remaining % 3600) / 60).toString().padStart(2, "0")}:{(remaining % 60).toString().padStart(2, "0")}</p>}</div>}
          {!active && !participation.data && (!participation.error || participationMissing) && <Button onClick={() => start.mutate()} disabled={start.isPending || exam.data.status === "CANCELLED" || exam.data.status === "ENDED"}>Bắt đầu kỳ thi</Button>}
          {!active && participation.data && <p className="text-slate-500">Trạng thái tham gia: {participation.data.status}</p>}
          {active && <Button variant="destructive" onClick={() => { if (window.confirm("Kết thúc kỳ thi? Các phiên đang mở sẽ kết thúc; không tạo bài nộp tự động.")) finalize.mutate(); }} disabled={finalize.isPending}>Kết thúc kỳ thi</Button>}
          <ErrorAlert error={start.error ?? finalize.error} />
        </CardContent></Card>
        {active && <>
          <div className="flex flex-wrap items-start justify-between gap-3"><ErrorAlert error={problems.error} />{problems.error && <Button variant="outline" onClick={() => void problems.refetch()}>Tải lại đề</Button>}</div>
          {problems.isPending && <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải đề" />}
          {problems.data?.items.map((problem) => <Card key={problem.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6"><div><p className="font-semibold">{problem.order_index}. {problem.title}</p><p className="text-sm text-slate-500">Tối đa {problem.max_score} điểm · {problem.time_limit_ms} ms · {problem.memory_limit_mb} MB</p></div><Button asChild variant={problemId === problem.id ? "default" : "outline"}><Link to={`/student/exams/${examId}/problems/${problem.id}`} onClick={() => { setSession(null); setSessionContent(""); setSessionRecovered(false); }}>Mở bài</Link></Button></CardContent></Card>)}
          {problemId && selected && <Card><CardContent className="space-y-4 pt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-bold">{selected.title}</h3><Button asChild variant="ghost"><Link to={`/student/exams/${examId}`} onClick={() => { setSession(null); setSessionContent(""); setSessionRecovered(false); }}>Đóng bài</Link></Button></div>
            <ErrorAlert error={sessionError} />
            {selectedSession && readySessionId === selectedSession.id && <><div><h4 className="font-semibold">Đề bài</h4><p className="whitespace-pre-wrap">{selected.description}</p></div>
            {selected.input_format && <div><h4 className="font-semibold">Dữ liệu vào</h4><p className="whitespace-pre-wrap">{selected.input_format}</p></div>}{selected.output_format && <div><h4 className="font-semibold">Dữ liệu ra</h4><p className="whitespace-pre-wrap">{selected.output_format}</p></div>}{selected.constraints && <div><h4 className="font-semibold">Ràng buộc</h4><p className="whitespace-pre-wrap">{selected.constraints}</p></div>}
            {selected.samples.map((sample) => <div key={sample.order_index} className="grid gap-3 sm:grid-cols-2"><pre className="overflow-auto rounded-xl bg-slate-100 p-4 text-sm">{sample.input_data}</pre><pre className="overflow-auto rounded-xl bg-slate-100 p-4 text-sm">{sample.expected_output}</pre></div>)}
            </>}
            {!selectedSession && <div className="flex flex-wrap items-center gap-3"><label htmlFor="exam-language" className="text-sm font-semibold">Ngôn ngữ</label><select id="exam-language" className="h-10 rounded-lg border border-input bg-white px-3 text-sm" value={language ?? selected.supported_languages[0] ?? ""} onChange={(event) => setLanguage(event.currentTarget.value)}>{selected.supported_languages.map((item) => <option value={item} key={item}>{item}</option>)}</select><Button onClick={() => void openProblem(selected.id)}>Bắt đầu làm đề</Button></div>}
            {session && session.problem_id === problemId && user && <Workspace key={session.id} session={session} userId={user.id} initialContent={sessionContent} requireIoExplanation={selected.require_io_explanation} onReady={setReadySessionId} recovered={sessionRecovered} onClosed={() => setSession(null)} />}
          </CardContent></Card>}
        </>}
      </>}
    </div>
  );
}
