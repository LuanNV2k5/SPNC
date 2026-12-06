import { LoaderCircle } from "lucide-react";
import { Card, CardContent } from "../../components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { api, call, type Schemas } from "../../api/client";
import { ErrorAlert } from "../../ui/ErrorAlert";

type Stats = Schemas["ClassStatisticsResponse"] | Schemas["ExamStatisticsResponse"];
type Scope = "class" | "exam";

export function StatisticsPanel({ scope, id }: { scope: Scope; id: string }) {
  const stats = useQuery({
    queryKey: ["statistics", scope, id],
    queryFn: async (): Promise<Stats> => scope === "class"
      ? await call(api.GET("/api/v1/classes/{class_id}/statistics", { params: { path: { class_id: id } } }))
      : await call(api.GET("/api/v1/exams/{exam_id}/statistics", { params: { path: { exam_id: id } } })),
  });
  if (stats.isPending) return <div className="flex justify-center py-12" role="status" aria-label="Đang tải thống kê"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (stats.error || !stats.data) return <ErrorAlert error={stats.error} />;
  const data = stats.data as Stats;
  const unit = data.score.unit === "POINTS" ? "điểm" : "%";
  return <div className="space-y-4">
    <ErrorAlert error={stats.error} />
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      <Metric label="Học sinh" value={data.student_count} />
      <Metric label="Có điểm" value={data.score.scored_student_count} />
      <Metric label="Điểm trung bình" value={data.score.average == null ? "—" : `${data.score.average.toFixed(1)} ${unit}`} />
      <Metric label="Thời gian làm trung bình" value={formatDuration(data.average_working_time_seconds)} />
      <Metric label="Lượt nộp" value={data.submissions.total} />
      <Metric label="Đã chấm" value={data.submissions.judged} />
      <Metric label="Đúng toàn bộ" value={data.submissions.accepted_ratio == null ? "—" : `${Math.round(data.submissions.accepted_ratio * 100)}%`} />
    </div>
    <Card><CardContent className="pt-6">
      <h3 className="mb-4 font-semibold">Phân bố theo phần trăm điểm tối đa</h3>
      <div className="space-y-3">{data.score.distribution.map((bucket) => {
        const width = data.score.scored_student_count ? bucket.count / data.score.scored_student_count * 100 : 0;
        return <div key={`${bucket.range_start}-${bucket.range_end}`} className="space-y-1">
          <p className="text-sm">{bucket.range_start}–{bucket.range_end}% · {bucket.count} học sinh</p>
          <progress className="h-2 w-full overflow-hidden rounded-full accent-blue-600" max={100} value={width} aria-label={`Khoảng ${bucket.range_start} đến ${bucket.range_end} phần trăm`} />
        </div>;
      })}</div>
    </CardContent></Card>
    <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Học sinh", "Điểm", "Lượt chạy", "Bài nộp", "Phiên"].map((heading) => <th className="px-6 py-4" key={heading}>{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{data.students.map((student) => <tr key={student.student_id}><td className="px-6 py-4">{student.full_name ?? student.username}<div className="text-xs text-slate-500">{student.username}</div></td><td className="px-6 py-4">{student.score == null ? <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">Chưa có điểm</span> : `${student.score.toFixed(1)} ${unit}`}</td><td className="px-6 py-4">{student.run_count}</td><td className="px-6 py-4">{student.submission_count}</td><td className="px-6 py-4">{student.session_count}</td></tr>)}</tbody></table></div>{data.students.length === 0 && <p className="p-6 text-slate-500">Chưa có dữ liệu học sinh.</p>}</Card>
  </div>;
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  if (minutes > 0) return `${minutes} phút ${remainder} giây`;
  return `${remainder} giây`;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>;
}
