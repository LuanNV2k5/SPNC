import { LoaderCircle } from "lucide-react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { useQuery } from "@tanstack/react-query";
import { listClassAssignments } from "./teacherApi";

const fmt = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN") : "Không đặt hạn";
const examStatus: Record<string, string> = { SCHEDULED: "Sắp diễn ra", ONGOING: "Đang diễn ra", ENDED: "Đã kết thúc" };

export function ClassAssignmentsPanel({ classId }: { classId: string }) {
  const assignments = useQuery({ queryKey: ["t", "class-assignments", classId], queryFn: () => listClassAssignments(classId) });
  if (assignments.isPending) return <div className="flex justify-center py-12" role="status" aria-label="Đang tải bài tập"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  const practiceItems = assignments.data?.items ?? [];
  const examItems = assignments.data?.exam_items ?? [];
  const practiceIds = new Set(practiceItems.map(item => item.problem_id));
  const examsByProblem = new Map<string, typeof examItems>();
  for (const exam of examItems) examsByProblem.set(exam.problem_id, [...(examsByProblem.get(exam.problem_id) ?? []), exam]);

  return <div className="space-y-4">
    <ErrorAlert error={assignments.error} />
    {practiceItems.length === 0 && examItems.length === 0 && <Card><CardContent className="py-10 text-center"><p className="font-semibold">Lớp chưa có bài tập hoặc kỳ thi được giao</p><p className="mt-1 text-sm text-slate-500">Bài đã phát hành và các kỳ thi gán cho lớp sẽ hiển thị tại đây.</p><Button asChild className="mt-4"><Link to="/teacher/problems">Mở kho đề</Link></Button></CardContent></Card>}
    {(practiceItems.length > 0 || examItems.length > 0) && <Card className="gap-0 overflow-hidden">
      <div className="class-roster-card-head"><div><h3>Bài tập được giao</h3><p>Bài luyện tập và đề thi đã gán cho lớp này.</p></div><span>{practiceItems.length + examItems.filter(item => !practiceIds.has(item.problem_id)).length} nội dung</span></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm" data-testid="class-assignment-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Bài tập</th><th className="p-4">Tên kỳ thi</th><th className="p-4">Hạn / thời gian</th><th className="p-4">Tiến độ</th><th className="p-4">Thao tác</th></tr></thead><tbody className="divide-y divide-slate-100">
        {practiceItems.map(item => {
          const exams = examsByProblem.get(item.problem_id) ?? [];
          return <tr key={`practice-${item.problem_id}`}>
            <td className="p-4 font-semibold">{item.title}<p className="mt-1 text-xs font-normal text-slate-500">Bài luyện tập</p></td>
            <td className="p-4">{exams.length ? <div className="flex flex-col items-start gap-1.5">{exams.map(exam => <Link className="font-medium text-blue-700 hover:underline" key={exam.exam_id} to={`/teacher/exams/${exam.exam_id}`}>{exam.exam_title}</Link>)}</div> : <span className="text-slate-400">Không thuộc kỳ thi</span>}</td>
            <td className="p-4">{fmt(item.due_at)}</td>
            <td className="p-4"><div className="space-y-1 text-xs"><p>Đã nộp <strong>{item.submitted_count}/{item.student_count}</strong></p><p>Đạt mọi test <strong>{item.passed_all_count}/{item.student_count}</strong></p></div></td>
            <td className="p-4"><Button asChild size="sm" variant="outline"><Link to={`/teacher/classes/${classId}/assignments/${item.problem_id}`}>Theo dõi bài</Link></Button></td>
          </tr>;
        })}
        {examItems.filter(item => !practiceIds.has(item.problem_id)).map((item, index) => <tr key={`exam-${item.exam_id}-${item.problem_id}-${index}`}>
          <td className="p-4 font-semibold">{item.problem_title}<p className="mt-1 text-xs font-normal text-slate-500">Bài trong kỳ thi · Câu {item.order_index + 1}</p></td>
          <td className="p-4"><Link className="font-medium text-blue-700 hover:underline" to={`/teacher/exams/${item.exam_id}`}>{item.exam_title}</Link><p className="mt-1"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs text-blue-700">{examStatus[item.exam_status] ?? item.exam_status}</span></p></td>
          <td className="p-4"><span className="block text-xs text-slate-500">Mở</span>{fmt(item.start_time)}<span className="mt-1 block text-xs text-slate-500">Kết thúc {fmt(item.end_time)}</span></td>
          <td className="p-4 text-slate-500">Theo dõi trong kỳ thi</td>
          <td className="p-4"><Button asChild size="sm" variant="outline"><Link to={`/teacher/exams/${item.exam_id}`}>Theo dõi kỳ thi</Link></Button></td>
        </tr>)}
      </tbody></table></div>
      <div className="grid grid-cols-2 gap-3 border-t p-4 sm:grid-cols-4">{[
        ["Bài luyện tập", practiceItems.length],
        ["Bài trong kỳ thi", examItems.filter(item => !practiceIds.has(item.problem_id)).length],
        ["Đang diễn ra", examItems.filter(item => item.exam_status === "ONGOING").length],
        ["Sắp diễn ra", examItems.filter(item => item.exam_status === "SCHEDULED").length],
      ].map(([label, value]) => <div className="rounded-xl bg-slate-50 p-3" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-lg font-bold">{value}</p></div>)}</div>
    </Card>}
  </div>;
}
