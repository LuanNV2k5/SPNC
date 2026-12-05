import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Button as UiButton } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { LoaderCircle } from "lucide-react";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { listAllClasses, listExams, keys, createExam, getExam, updateExam, listExamClasses, assignExamClass, unassignExamClass, listExamProblems, attachExamProblem, detachExamProblem, publishExam, cancelExam, getExamObservation } from "./teacherApi";
import { getProblem, listProblems } from "./problemApi";
import { StatisticsPanel } from "./StatisticsPanel";
import { ListPager } from "./ListPager";

const statusText: Record<string, string> = { DRAFT: "Bản nháp", SCHEDULED: "Đã lên lịch", ONGOING: "Đang diễn ra", ENDED: "Đã kết thúc", CANCELLED: "Đã hủy" };
const localDate = (value: string) => { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const isoDate = (value: string) => new Date(value).toISOString();

export function ExamsPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const isNew = examId === "new";
  const [examPage, setExamPage] = useState(1);
  const exams = useQuery({ queryKey: keys.exams(examPage), queryFn: () => listExams(examPage), enabled: !examId });
  const exam = useQuery({ queryKey: keys.exam(examId ?? ""), queryFn: () => getExam(examId!), enabled: !!examId && !isNew });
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
  const [duration, setDuration] = useState<number | string>(90);
  const [viewResults, setViewResults] = useState(false);
  const [classId, setClassId] = useState<string | null>(null);
  const [problemId, setProblemId] = useState<string | null>(null);
  const [maxScore, setMaxScore] = useState<number | string>(100);
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!exam.data) return;
    setTitle(exam.data.title); setDescription(exam.data.description ?? "");
    setStart(localDate(exam.data.start_time)); setEnd(localDate(exam.data.end_time));
    setDuration(exam.data.duration_minutes ?? 90); setViewResults(exam.data.allow_view_result_after);
  }, [exam.data]);

  const refresh = () => { void qc.invalidateQueries({ queryKey: keys.exams() }); if (examId && !isNew) { void qc.invalidateQueries({ queryKey: keys.exam(examId) }); void qc.invalidateQueries({ queryKey: keys.examClasses(examId) }); void qc.invalidateQueries({ queryKey: keys.examProblems(examId) }); void qc.invalidateQueries({ queryKey: ["t", "exam-observation", examId] }); } };
  const save = useMutation({ mutationFn: () => isNew ? createExam({ title, description: description || null, start_time: isoDate(start), end_time: isoDate(end), duration_minutes: Number(duration) || null, allow_view_result_after: viewResults }) : updateExam(examId!, { title, description, start_time: isoDate(start), end_time: isoDate(end), duration_minutes: Number(duration) || null, allow_view_result_after: viewResults }), onSuccess: (saved) => { refresh(); if (isNew) navigate(`/teacher/exams/${saved.id}`, { replace: true }); } });
  const attachClass = useMutation({ mutationFn: () => assignExamClass(examId!, classId!), onSuccess: () => { setClassId(null); refresh(); } });
  const removeClass = useMutation({ mutationFn: (id: string) => unassignExamClass(examId!, id), onSuccess: refresh });
  const attachProblem = useMutation({ mutationFn: () => attachExamProblem(examId!, problemId!, examProblems.data?.length ?? 0, Number(maxScore)), onSuccess: () => { setProblemId(null); refresh(); } });
  const removeProblem = useMutation({ mutationFn: (id: string) => detachExamProblem(examId!, id), onSuccess: refresh });
  const publish = useMutation({ mutationFn: () => publishExam(examId!), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (reason: string) => cancelExam(examId!, reason), onSuccess: refresh });
  const observation = useQuery({ queryKey: keys.examObservation(examId ?? "", page), queryFn: () => getExamObservation(examId!, page), enabled: !!examId && !isNew });
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(); };

  if (!examId) return <div className="space-y-6"><PageHeader eyebrow="Không gian giảng viên" title="Kỳ thi" description="Lập lịch thi, chọn lớp và đề bài, theo dõi tình trạng tham gia." action={<UiButton asChild><Link to="/teacher/exams/new">Tạo kỳ thi</Link></UiButton>} /><ErrorAlert error={exams.error} />{exams.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>}{exams.data && exams.data.items.length === 0 && <Card><CardContent className="space-y-4 py-10 text-center"><p className="font-semibold">Chưa có kỳ thi</p><UiButton asChild><Link to="/teacher/exams/new">Tạo kỳ thi đầu tiên</Link></UiButton></CardContent></Card>}{!!exams.data?.items.length && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Tên kỳ thi</th><th className="p-4">Thời gian</th><th className="p-4">Trạng thái</th><th className="p-4">Thao tác</th></tr></thead><tbody className="divide-y divide-slate-100">{exams.data.items.map((item) => <tr key={item.id}><td className="p-4"><strong>{item.title}</strong><p className="text-xs text-slate-500">{item.description}</p></td><td className="p-4">{new Date(item.start_time).toLocaleString("vi-VN")}<p className="text-xs text-slate-500">đến {new Date(item.end_time).toLocaleString("vi-VN")}</p></td><td className="p-4"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{statusText[item.status] ?? item.status}</span></td><td className="p-4"><UiButton asChild variant="outline" size="sm"><Link to={`/teacher/exams/${item.id}`}>Quản lý</Link></UiButton></td></tr>)}</tbody></table></div><ListPager total={exams.data.total} page={examPage} onChange={setExamPage} /></Card>}</div>;

  const canConfigure = isNew || exam.data?.status === "DRAFT";
  const classesById = new Map((classes.data?.items ?? []).map((item) => [item.id, item.name]));
  const problemsById = new Map([...(problems.data?.items ?? []).map((item) => [item.id, item.title] as const), ...(attachedProblems.data?.entries() ?? [])]);
  return <div className="space-y-6"><PageHeader eyebrow="Không gian giảng viên" title={isNew ? "Tạo kỳ thi" : exam.data?.title ?? "Kỳ thi"} action={<UiButton asChild variant="outline"><Link to="/teacher/exams">Danh sách kỳ thi</Link></UiButton>} />
    {!isNew && exam.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>}<ErrorAlert error={exam.error} />
    {(isNew || exam.data) && <Card><CardContent className="pt-6"><form onSubmit={submit} className="space-y-4"><h3 className="font-semibold">{isNew ? "Thông tin kỳ thi" : "Cấu hình kỳ thi"}</h3><div className="grid gap-4 sm:grid-cols-2">
      <label className="space-y-2"><span className="block text-sm font-semibold">Tên kỳ thi</span><Input value={title} onChange={(e) => setTitle(e.currentTarget.value)} required disabled={!canConfigure} /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Thời lượng (phút)</span><Input type="number" value={duration} onChange={(e) => setDuration(e.currentTarget.value)} min={1} disabled={!canConfigure} /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Bắt đầu</span><Input type="datetime-local" value={start} onChange={(e) => setStart(e.currentTarget.value)} required disabled={!canConfigure} /></label>
      <label className="space-y-2"><span className="block text-sm font-semibold">Kết thúc</span><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.currentTarget.value)} required disabled={!canConfigure} /></label>
    </div><label className="block space-y-2"><span className="block text-sm font-semibold">Mô tả</span><textarea className="min-h-24 w-full rounded-xl border border-input bg-white p-3 text-sm" value={description} onChange={(e) => setDescription(e.currentTarget.value)} disabled={!canConfigure} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-blue-600" checked={viewResults} onChange={(e) => setViewResults(e.currentTarget.checked)} disabled={!canConfigure} />Cho phép sinh viên xem kết quả sau kỳ thi</label>{canConfigure && <UiButton type="submit" disabled={save.isPending}>{isNew ? "Tạo kỳ thi" : "Lưu cấu hình"}</UiButton>}<ErrorAlert error={save.error} />{!isNew && <p className="text-sm text-slate-500">Trạng thái: {statusText[exam.data?.status ?? ""] ?? exam.data?.status}</p>}</form></CardContent></Card>}
    {!isNew && exam.data && <>
      <Card><CardContent className="space-y-4 pt-6"><h3 className="font-semibold">Lớp tham gia</h3><div className="flex flex-wrap items-end gap-3"><label className="min-w-[220px] flex-1 space-y-2"><span className="block text-sm font-semibold">Chọn lớp</span><select className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm" value={classId ?? ""} onChange={(e) => setClassId(e.currentTarget.value || null)} disabled={!canConfigure}><option value="">Lớp của bạn</option>{(classes.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.academic_year}</option>)}</select></label><UiButton onClick={() => attachClass.mutate()} disabled={!classId || !canConfigure || attachClass.isPending}>Gắn lớp</UiButton></div>{assigned.data?.map((item) => <div key={item.class_id} className="flex items-center justify-between"><span>{classesById.get(item.class_id) ?? item.class_id}</span>{canConfigure && <UiButton size="sm" variant="ghost" disabled={removeClass.isPending} onClick={() => removeClass.mutate(item.class_id)}>Gỡ</UiButton>}</div>)}<ErrorAlert error={classes.error ?? assigned.error ?? attachClass.error ?? removeClass.error} />{assigned.data?.length === 0 && <p className="text-sm text-slate-500">Chưa gắn lớp nào.</p>}</CardContent></Card>
      <Card><CardContent className="space-y-4 pt-6"><h3 className="font-semibold">Đề bài và điểm tối đa</h3><label className="block space-y-2"><span className="block text-sm font-semibold">Tìm đề theo tên</span><Input placeholder="Nhập tên đề trong kho" value={problemSearch} maxLength={100} onChange={(event) => { setProblemSearch(event.currentTarget.value); setProblemPage(1); setProblemId(null); }} disabled={!canConfigure} /></label><div className="grid items-end gap-3 sm:grid-cols-3"><label className="space-y-2"><span className="block text-sm font-semibold">Đề bài</span><select className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm" value={problemId ?? ""} onChange={(e) => setProblemId(e.currentTarget.value || null)} disabled={!canConfigure || problems.isPending || problemSearchSettling}><option value="">{problems.isPending || problemSearchSettling ? "Đang tìm đề…" : "Chọn đề"}</option>{(problems.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label className="space-y-2"><span className="block text-sm font-semibold">Điểm</span><Input type="number" value={maxScore} onChange={(e) => setMaxScore(e.currentTarget.value)} min={1} disabled={!canConfigure} /></label><UiButton onClick={() => attachProblem.mutate()} disabled={!problemId || !canConfigure || problemSearchSettling || attachProblem.isPending}>Thêm đề</UiButton></div>{problems.data?.items.length === 0 && <p className="text-sm text-slate-500">Không tìm thấy đề phù hợp.</p>}{problems.data && problems.data.total > 20 && <nav aria-label="Phân trang đề" className="flex items-center gap-2"><UiButton size="sm" variant="outline" disabled={problemPage <= 1} onClick={() => { setProblemPage(problemPage - 1); setProblemId(null); }}>Trang trước</UiButton><span className="text-sm">Trang {problemPage} / {Math.ceil(problems.data.total / 20)}</span><UiButton size="sm" variant="outline" disabled={problemPage >= Math.ceil(problems.data.total / 20)} onClick={() => { setProblemPage(problemPage + 1); setProblemId(null); }}>Trang sau</UiButton></nav>}{examProblems.data?.map((item) => <div key={item.problem_id} className="flex items-center justify-between"><span>{problemsById.get(item.problem_id) ?? item.problem_id} <span className="text-slate-500">· {item.max_score} điểm</span></span>{canConfigure && <UiButton size="sm" variant="ghost" disabled={removeProblem.isPending} onClick={() => removeProblem.mutate(item.problem_id)}>Gỡ</UiButton>}</div>)}<ErrorAlert error={problems.error ?? attachedProblems.error ?? attachProblem.error ?? removeProblem.error} /></CardContent></Card>
      <Card><CardContent className="space-y-4 pt-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Vòng đời kỳ thi</h3><p className="text-sm text-slate-500">Chỉ phát hành khi đã có ít nhất một lớp và một đề đủ bộ kiểm thử.</p></div><div className="flex gap-2">{exam.data.status === "DRAFT" && <UiButton onClick={() => publish.mutate()} disabled={publish.isPending}>Phát hành</UiButton>}{["DRAFT", "SCHEDULED"].includes(exam.data.status) && <UiButton variant="destructive" disabled={cancel.isPending} onClick={() => { const reason = window.prompt("Lý do hủy kỳ thi:"); if (reason?.trim()) cancel.mutate(reason.trim()); }}>Hủy kỳ thi</UiButton>}</div></div><ErrorAlert error={publish.error ?? cancel.error} />{exam.data.cancel_reason && <p className="text-sm">Lý do hủy: {exam.data.cancel_reason}</p>}</CardContent></Card>
      <Card><CardContent className="space-y-4 pt-6"><h3 className="font-semibold">Tình trạng sinh viên</h3><ErrorAlert error={observation.error} />{observation.isPending ? <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải tình trạng sinh viên" /> : <><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Sinh viên", "Trạng thái", "Đề đã nộp", "Tín hiệu", "Bắt đầu"].map((heading) => <th key={heading} className="p-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{observation.data?.items.map((item) => <tr key={item.student_id}><td className="p-3">{item.full_name}<p className="text-xs text-slate-500">{item.username}</p></td><td className="p-3">{item.participation_status}</td><td className="p-3">{item.submitted_problem_count}</td><td className="p-3">{item.signal_count}</td><td className="p-3">{item.started_at ? new Date(item.started_at).toLocaleString("vi-VN") : "—"}</td></tr>)}</tbody></table></div>{observation.data && observation.data.total > 20 && <nav aria-label="Phân trang sinh viên" className="flex items-center gap-2"><UiButton size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</UiButton><span className="text-sm">Trang {page} / {Math.ceil(observation.data.total / 20)}</span><UiButton size="sm" variant="outline" disabled={page >= Math.ceil(observation.data.total / 20)} onClick={() => setPage(page + 1)}>Trang sau</UiButton></nav>}{observation.data?.items.length === 0 && <p className="text-sm text-slate-500">Chưa có sinh viên tham gia.</p>}</>}</CardContent></Card>
      <Card><CardContent className="space-y-4 pt-6"><h3 className="font-semibold">Thống kê kết quả</h3><StatisticsPanel scope="exam" id={examId!} /></CardContent></Card>
    </>}
  </div>;
}
