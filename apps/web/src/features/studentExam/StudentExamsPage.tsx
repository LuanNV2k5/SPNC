import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { listExams } from "./studentExamApi";

const statusLabel: Record<string, string> = {
  DRAFT: "Bản nháp", SCHEDULED: "Sắp diễn ra", ONGOING: "Đang diễn ra", ENDED: "Đã kết thúc", CANCELLED: "Đã hủy",
};

export function StudentExamsPage() {
  const [page, setPage] = useState(1);
  const exams = useQuery({ queryKey: ["student-exams", page], queryFn: () => listExams(page) });
  const totalPages = Math.ceil((exams.data?.total ?? 0) / 20);
  return <div className="space-y-6">
    <PageHeader eyebrow="Không gian sinh viên" title="Kỳ thi" description="Xem lịch và trạng thái các kỳ thi được giao cho bạn." />
    <ErrorAlert error={exams.error} />
    {exams.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div>}
    {exams.data && exams.data.items.length === 0 && <Card><CardContent className="pt-6 text-slate-500">Hiện chưa có kỳ thi được giao.</CardContent></Card>}
    {exams.data && exams.data.items.length > 0 && <Card className="overflow-hidden gap-0">
      <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-4">Kỳ thi</th><th className="px-6 py-4">Thời gian</th><th className="px-6 py-4">Trạng thái</th><th className="px-6 py-4"><span className="sr-only">Thao tác</span></th></tr></thead>
        <tbody className="divide-y divide-slate-100">{exams.data.items.map((exam) => <tr className="hover:bg-slate-50/70" key={exam.id}>
          <td className="px-6 py-4"><div className="font-semibold text-slate-900">{exam.title}</div>{exam.description && <p className="mt-1 text-slate-500">{exam.description}</p>}</td>
          <td className="px-6 py-4 text-slate-700"><div>{new Date(exam.start_time).toLocaleString("vi-VN")}</div><div className="mt-1 text-slate-500">đến {new Date(exam.end_time).toLocaleString("vi-VN")}</div></td>
          <td className="px-6 py-4"><span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{statusLabel[exam.status] ?? exam.status}</span></td>
          <td className="px-6 py-4"><Button asChild size="sm" variant="outline"><Link to={`/student/exams/${exam.id}`}>Chi tiết</Link></Button></td>
        </tr>)}</tbody>
      </table></div>
    </Card>}
    {totalPages > 1 && <nav className="flex items-center gap-3" aria-label="Phân trang kỳ thi">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
      <span className="text-sm text-slate-600">Trang {page} / {totalPages}</span>
      <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button>
    </nav>}
  </div>;
}
