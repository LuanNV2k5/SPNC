import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, call } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";

const size = 20;
const verdictLabel: Record<string, string> = { ACCEPTED: "Đúng", WRONG_ANSWER: "Sai kết quả", COMPILE_ERROR: "Lỗi biên dịch", RUNTIME_ERROR: "Lỗi khi chạy", TIME_LIMIT_EXCEEDED: "Quá thời gian", MEMORY_LIMIT_EXCEEDED: "Quá bộ nhớ", OUTPUT_LIMIT_EXCEEDED: "Output quá lớn", INTERNAL_ERROR: "Lỗi hệ thống" };
const cell = "px-4 py-3";

function Loading() {
  return <div className="flex justify-center py-12" role="status" aria-label="Đang tải dữ liệu"><LoaderCircle className="animate-spin text-blue-600" /></div>;
}

export function StudentProgressPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "points" ? "points" : "submissions";
  return <div className="space-y-6"><PageHeader eyebrow="Không gian học sinh" title="Tiến độ của tôi" description="Xem lại bài đã nộp và điểm luyện tập của chính bạn." />
    <Tabs value={tab} onValueChange={(value) => setParams(value === "points" ? { tab: "points" } : {})}>
      <TabsList aria-label="Tiến độ"><TabsTrigger value="submissions">Lịch sử bài nộp</TabsTrigger><TabsTrigger value="points">Điểm luyện tập</TabsTrigger></TabsList>
      <TabsContent value="submissions"><Submissions /></TabsContent><TabsContent value="points"><Points /></TabsContent>
    </Tabs>
  </div>;
}

function Submissions() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["student-progress", "submissions", page], queryFn: () => call(api.GET("/api/v1/my/submissions", { params: { query: { page, size } } })) });
  if (q.isPending) return <Loading />;
  return <div className="space-y-4"><ErrorAlert error={q.error} />{q.data && <>
    {q.data.items.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-slate-500">Bạn chưa nộp bài nào.</div> : <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Thời điểm", "Đề bài", "Trạng thái", "Kết quả", "Điểm", "Thao tác"].map((heading) => <th className={cell} key={heading}>{heading}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{q.data.items.map((item) => <tr key={item.id}>
        <td className={cell}>{new Date(item.created_at).toLocaleString("vi-VN")}</td>
        <td className={cell}><Link className="font-semibold text-blue-600" to={item.exam_id ? `/student/exams/${item.exam_id}/problems/${item.problem_id}` : `/practice/problems/${item.problem_id}`}>Mở đề</Link><div className="text-xs text-slate-500">{item.exam_id ? "Bài thi" : "Luyện tập"}</div></td>
        <td className={cell}><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{item.status === "COMPLETED" ? "Đã chấm" : item.status === "FAILED_INTERNAL" ? "Lỗi xử lý" : "Đang chấm"}</span></td>
        <td className={cell}>{item.result_visible ? verdictLabel[item.verdict ?? ""] ?? item.verdict ?? "Chưa có kết quả" : "Kết quả đang ẩn"}</td>
        <td className={cell}>{item.result_visible ? item.score ?? "—" : "—"}</td>
        <td className={cell}><Button asChild size="sm" variant="outline"><Link to={`/student/progress/submissions/${item.id}`}>Chi tiết</Link></Button></td>
      </tr>)}</tbody>
    </table></div></Card>}
    {q.data.total > size && <nav className="flex items-center gap-3" aria-label="Phân trang bài nộp"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button><span className="text-sm">Trang {page} / {Math.ceil(q.data.total / size)}</span><Button size="sm" variant="outline" disabled={page >= Math.ceil(q.data.total / size)} onClick={() => setPage(page + 1)}>Trang sau</Button></nav>}
  </>}</div>;
}

function Points() {
  const q = useQuery({ queryKey: ["student-progress", "points"], queryFn: () => call(api.GET("/api/v1/my/points")) });
  if (q.isPending) return <Loading />;
  return <div className="space-y-4"><ErrorAlert error={q.error} />{q.data && <>
    <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">Tổng điểm luyện tập</p><p className="mt-1 text-3xl font-bold">{q.data.total}</p></CardContent></Card>
    <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Thời điểm", "Hoạt động", "Đề bài", "Điểm"].map((heading) => <th className={cell} key={heading}>{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{q.data.transactions.map((item, index) => <tr key={`${item.created_at}-${item.submission_id ?? index}`}><td className={cell}>{new Date(item.created_at).toLocaleString("vi-VN")}</td><td className={cell}>{item.reason}</td><td className={cell}>{item.problem_title ?? "—"}</td><td className={cell}>{item.amount > 0 ? `+${item.amount}` : item.amount}</td></tr>)}</tbody></table></div>{q.data.transactions.length === 0 && <p className="p-6 text-slate-500">Chưa có giao dịch điểm.</p>}</Card>
  </>}</div>;
}
