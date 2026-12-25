import { LoaderCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { getClassAssignmentSettings, listClassAssignments, updateClassAssignmentSettings, type ClassAssignmentSettings } from "./teacherApi";

function asLocalInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function ClassAssignmentPage() {
  const { classId = "", problemId = "" } = useParams();
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["t", "class-assignment-settings", classId, problemId], queryFn: () => getClassAssignmentSettings(classId, problemId) });
  const progress = useQuery({ queryKey: ["t", "class-assignment-progress", classId, problemId], queryFn: () => listClassAssignments(classId).then((res) => res.items.find((item) => item.problem_id === problemId) ?? null) });
  const [draft, setDraft] = useState<ClassAssignmentSettings | null>(null);
  const [dueAt, setDueAt] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (settings.data) {
      setDraft(settings.data);
      setDueAt(asLocalInput(settings.data.due_at));
    }
  }, [settings.data]);
  const save = useMutation({
    mutationFn: () => updateClassAssignmentSettings(classId, problemId, {
      due_at: dueAt ? new Date(dueAt).toISOString() : null,
      points_possible: draft!.points_possible,
      prevent_paste: draft!.prevent_paste,
      fullscreen_required: draft!.fullscreen_required,
      allow_failed_submission: draft!.allow_failed_submission,
      allow_submit_without_run: draft!.allow_submit_without_run,
    }),
    onSuccess: async () => {
      setSaved(true);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["t", "class-assignment-settings", classId, problemId] }),
        qc.invalidateQueries({ queryKey: ["t", "class-assignment-progress", classId, problemId] }),
        qc.invalidateQueries({ queryKey: ["t", "class-assignments", classId] }),
      ]);
    },
  });
  if (settings.isPending || progress.isPending) return <div className="flex justify-center py-20" role="status" aria-label="Đang tải bài tập"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (!draft || !progress.data) return <div className="space-y-4"><ErrorAlert error={settings.error ?? progress.error} /><Button asChild variant="outline"><Link to={`/teacher/classes/${classId}`}>Quay lại lớp</Link></Button></div>;
  const update = (key: keyof ClassAssignmentSettings, value: boolean | number) => setDraft((current) => current ? { ...current, [key]: value } : current);
  const passed = progress.data.students.filter((student) => student.state === "SUBMITTED" && student.passed_tests === student.total_tests && student.total_tests > 0).length;
  const fullscreenExits = progress.data.students.reduce((sum, student) => sum + student.fullscreen_exit_count, 0);

  return <div className="space-y-6">
    <PageHeader eyebrow="Theo dõi bài tập" title={draft.title} description="Tiến độ của lớp, kết quả test và tùy chọn giao bài." action={<Button asChild variant="outline"><Link to={`/teacher/classes/${classId}`}>Quay lại lớp</Link></Button>} />
    <ErrorAlert error={settings.error ?? progress.error ?? save.error} />
    {saved && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Đã lưu tùy chọn bài tập.</p>}
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Metric label="Đã nộp" value={`${progress.data.submitted_count}/${progress.data.student_count}`} />
      <Metric label="Đạt tất cả test" value={`${passed}/${progress.data.student_count}`} />
      <Metric label="Đang làm" value={`${progress.data.in_progress_count}/${progress.data.student_count}`} />
      <Metric label="Chưa bắt đầu" value={`${progress.data.not_started_count}/${progress.data.student_count}`} />
      <Metric label="Lần rời toàn màn hình" value={String(fullscreenExits)} />
    </div>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="gap-0 overflow-hidden"><CardHeader><CardTitle>Bài làm của sinh viên</CardTitle></CardHeader>
        <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Sinh viên", "Trạng thái", "Test", "Lần chạy", "Rời toàn màn hình", "Ngày nộp", ""].map((label) => <th className="p-4" key={label}>{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
          {progress.data.students.map((student) => <tr key={student.student_id}>
            <td className="p-4"><Link className="font-semibold text-blue-700 hover:underline" to={`/teacher/classes/${classId}/students/${student.student_id}`}>{student.full_name ?? student.username}</Link><p className="text-xs text-slate-500">{student.username}</p></td>
            <td className="p-4">{stateLabel(student.state)}</td>
            <td className="p-4">{student.total_tests ? `${student.passed_tests}/${student.total_tests}` : "Chưa chạy test"}</td>
            <td className="p-4">{student.run_count}</td>
            <td className={student.fullscreen_exit_count ? "p-4 font-semibold text-rose-700" : "p-4"}>{student.fullscreen_exit_count}</td>
            <td className="p-4">{student.submitted_at ? new Date(student.submitted_at).toLocaleString("vi-VN") : "—"}</td>
            <td className="p-4">{student.submission_id ? <Button asChild size="sm" variant="outline"><Link to={`/teacher/classes/${classId}/students/${student.student_id}/submissions/${student.submission_id}`}>Xem bài</Link></Button> : student.session_id ? <Button asChild size="sm" variant="outline"><Link to={`/teacher/classes/${classId}/students/${student.student_id}/sessions/${student.session_id}`}>Xem phiên</Link></Button> : null}</td>
          </tr>)}
          {progress.data.students.length === 0 && <tr><td className="p-6 text-slate-500" colSpan={7}>Lớp chưa có sinh viên.</td></tr>}
        </tbody></table></div>
      </Card>
      <Card><CardHeader><CardTitle>Tùy chọn bài tập</CardTitle></CardHeader><CardContent className="space-y-5">
        <div className="space-y-2"><label htmlFor="assignment-due" className="text-sm font-semibold">Hạn nộp (không bắt buộc)</label><Input id="assignment-due" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.currentTarget.value)} /><p className="text-xs text-slate-500">Theo múi giờ thiết bị của bạn.</p></div>
        <div className="space-y-2"><label htmlFor="assignment-points" className="text-sm font-semibold">Thang điểm tối đa</label><Input id="assignment-points" type="number" min={1} max={1000} value={draft.points_possible} onChange={(event) => update("points_possible", Number(event.currentTarget.value))} /></div>
        <div className="space-y-3 border-t pt-4">
          <Toggle title="Chặn dán code" description="Sinh viên phải tự nhập mã trong trình soạn thảo." checked={draft.prevent_paste} onChange={(value) => update("prevent_paste", value)} />
          <Toggle title="Chỉ làm bài toàn màn hình" description="Bắt đầu bài tập ở chế độ toàn màn hình." checked={draft.fullscreen_required} onChange={(value) => update("fullscreen_required", value)} />
          <Toggle title="Cho nộp khi test chưa qua" description="Tắt để yêu cầu lần chạy gần nhất đạt tất cả test." checked={draft.allow_failed_submission} onChange={(value) => update("allow_failed_submission", value)} />
          <Toggle title="Nộp không cần chạy test" description="Cho phép lưu bài nộp trước khi chạy thử." checked={draft.allow_submit_without_run} onChange={(value) => update("allow_submit_without_run", value)} />
        </div>
        <Button className="w-full" disabled={save.isPending || draft.points_possible < 1 || draft.points_possible > 1000} onClick={() => { setSaved(false); save.mutate(); }}>{save.isPending ? "Đang lưu…" : "Lưu tùy chọn"}</Button>
      </CardContent></Card>
    </div>
  </div>;
}

function stateLabel(state: string) {
  return ({ SUBMITTED: "Đã nộp", SUBMITTED_PENDING: "Đang chấm", IN_PROGRESS: "Đang làm", NOT_STARTED: "Chưa bắt đầu" } as Record<string, string>)[state] ?? state;
}
function Metric({ label, value }: { label: string; value: string }) {
  return <Card><CardContent className="pt-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>;
}
function Toggle({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange(value: boolean): void }) {
  return <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-200 p-3"><span><span className="block text-sm font-semibold">{title}</span><span className="mt-1 block text-xs text-slate-500">{description}</span></span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.currentTarget.checked)} className="mt-1 size-4 accent-blue-600" /></label>;
}
