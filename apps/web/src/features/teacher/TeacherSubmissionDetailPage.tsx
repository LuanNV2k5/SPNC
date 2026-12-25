import { LoaderCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { t } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { getSubmissionDetail } from "./teacherApi";

const verdictLabel = (verdict?: string | null) => verdict ? t.verdicts[verdict] ?? verdict : "Chưa có kết quả";
const TextBlock = ({ title, value }: { title: string; value?: string | null }) => (
  <div className="min-w-0 space-y-1"><p className="text-sm font-medium">{title}</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-sm">{value ?? ""}</pre></div>
);

export function TeacherSubmissionDetailPage() {
  const { classId = "", studentId = "", submissionId = "" } = useParams();
  const query = useQuery({
    queryKey: ["t", "submission-detail", classId, studentId, submissionId],
    queryFn: () => getSubmissionDetail(classId, studentId, submissionId),
  });
  const item = query.data;

  if (query.isPending) return <div className="flex justify-center py-16" role="status" aria-label="Đang tải bài nộp"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (!item) return <div className="space-y-4"><ErrorAlert error={query.error} /><Button asChild variant="outline"><Link to={`/teacher/classes/${classId}/students/${studentId}`}>Quay lại học sinh</Link></Button></div>;

  return <div className="space-y-6">
    <PageHeader eyebrow="Quan sát lớp học" title="Chi tiết bài nộp" description={`${item.student_name} · ${item.problem_title}`} action={<Button asChild variant="outline"><Link to={`/teacher/classes/${classId}/students/${studentId}/sessions/${item.session_id}`}>Quay lại phiên</Link></Button>} />
    <ErrorAlert error={query.error} />
    <Card><CardContent className="space-y-2 pt-6">
      <p>Thời điểm nộp: {new Date(item.created_at).toLocaleString("vi-VN")}</p>
      <p>Trạng thái: {item.status} · Kết quả: {verdictLabel(item.verdict)} · Điểm: {item.score ?? "—"}</p>
      {item.compile_error_message && <TextBlock title="Lỗi biên dịch" value={item.compile_error_message} />}
    </CardContent></Card>

    <Card><CardHeader><CardTitle>Mô tả đầu vào/đầu ra của học sinh</CardTitle><p className="text-xs text-slate-500">{item.description_saved_at ? `Cập nhật lần cuối: ${new Date(item.description_saved_at).toLocaleString("vi-VN")}` : "Không có mô tả được ghi nhận trước lần nộp này."}</p></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><TextBlock title="Đầu vào" value={item.input_description} /><TextBlock title="Đầu ra" value={item.output_description} /></CardContent></Card>

    <Card><CardHeader><CardTitle>Mã nguồn đã nộp</CardTitle></CardHeader><CardContent>{item.code_available ? <TextBlock title="" value={item.source_code} /> : <p className="text-sm text-slate-500">Mã nguồn không còn khả dụng trong kho lưu trữ.</p>}</CardContent></Card>

    <Card><CardHeader><CardTitle>Kết quả từng bộ kiểm thử</CardTitle></CardHeader><CardContent className="space-y-5">
      {item.cases.length === 0 && <p className="text-sm text-slate-500">Chưa có chi tiết bộ kiểm thử.</p>}
      {item.cases.map((test) => <div key={test.testcase_id} className="space-y-3 rounded-xl border border-slate-200 p-4" data-testid="teacher-submission-case" data-sample={test.is_sample}>
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{test.is_sample ? "Test mẫu" : "Test ẩn"} #{test.order_index}</h3><span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">{verdictLabel(test.verdict)}</span><span className="text-xs text-slate-500">{test.execution_time_ms ?? "—"} ms · {test.memory_used_kb ?? "—"} KB</span></div>
        <div className="grid gap-3 sm:grid-cols-2"><TextBlock title="Input" value={test.input} /><TextBlock title="Output mong đợi" value={test.expected_output} />
          {test.is_sample ? <><TextBlock title="Output thực tế" value={test.stdout} /><TextBlock title="stderr" value={test.stderr} /></> : <p className="text-sm text-slate-500 sm:col-span-2">{test.actual_output_note}</p>}
        </div>
      </div>)}
    </CardContent></Card>
  </div>;
}
