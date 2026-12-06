import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, call } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { ErrorAlert } from "../../ui/ErrorAlert";

const pageSize = 20;
type GroupBy = "class" | "exam";
const td = "px-4 py-3";
const percent = (value: number | null) => value == null ? "—" : `${Math.round(value * 100)}%`;

export function AdminStatisticsPanel() {
  const [groupBy, setGroupBy] = useState<GroupBy>("class");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin", "statistics", groupBy, search, dateFrom, dateTo, page],
    queryFn: () => call(api.GET("/api/v1/admin/statistics", { params: { query: {
      group_by: groupBy, page, size: pageSize, search: search || undefined,
      date_from: dateFrom || undefined, date_to: dateTo || undefined,
    } } })),
  });
  const summary = query.data?.summary;
  const pages = Math.ceil((query.data?.total ?? 0) / pageSize);
  return <div className="space-y-4">
    <p className="text-sm text-slate-500">Báo cáo mô tả theo lớp hoặc kỳ thi. Khoảng ngày lọc thời điểm mở phiên và thời điểm nộp bài; không dùng để xếp loại học sinh.</p>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-2"><label htmlFor="statistics-search" className="text-sm font-semibold">{groupBy === "class" ? "Tìm lớp hoặc người quản lý" : "Tìm kỳ thi hoặc người quản lý"}</label><Input id="statistics-search" placeholder={groupBy === "class" ? "Tên lớp, năm học, người quản lý" : "Tên kỳ thi, người quản lý"} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }} /></div>
      <div className="space-y-2"><label htmlFor="statistics-from" className="text-sm font-semibold">Từ ngày</label><Input id="statistics-from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.currentTarget.value); setPage(1); }} /></div>
      <div className="space-y-2"><label htmlFor="statistics-to" className="text-sm font-semibold">Đến ngày</label><Input id="statistics-to" type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.currentTarget.value); setPage(1); }} /></div>
      <div className="space-y-2"><label htmlFor="statistics-group" className="text-sm font-semibold">Nhóm theo</label><select id="statistics-group" className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm" value={groupBy} onChange={(e) => { setGroupBy(e.currentTarget.value as GroupBy); setPage(1); }}><option value="class">Theo lớp</option><option value="exam">Theo kỳ thi</option></select></div>
    </div>
    {dateFrom && dateTo && dateFrom > dateTo && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</div>}
    <ErrorAlert error={query.error} />
    {query.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải thống kê"><LoaderCircle className="animate-spin text-blue-600" /></div> : query.data && summary && <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {[[groupBy === "class" ? "Số lớp" : "Số kỳ thi", summary.entity_count], ["Lượt học sinh", summary.student_scope_count], ["Phiên học", summary.session_count], ["Bài nộp", summary.submission_count], ["Đã chấm", summary.judged_submission_count], ["Tỷ lệ chấp nhận", percent(summary.accepted_ratio)]].map(([label, value]) => <Card key={label}><CardContent className="pt-6"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>)}
      </div>
      <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{(groupBy === "class" ? ["Lớp", "Người quản lý", "Học sinh", "Phiên", "Bài nộp", "Đã chấm", "Chấp nhận", "Hoạt động gần nhất"] : ["Kỳ thi", "Người quản lý", "Trạng thái", "Lớp", "Thí sinh", "Phiên", "Bài nộp", "Đã chấm", "Chấp nhận", "Hoạt động gần nhất"]).map((heading) => <th key={heading} className={td}>{heading}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {groupBy === "class" ? query.data.classes.map((item) => <tr key={item.id}><td className={td}><Link className="font-semibold text-blue-600" to={`/admin?tab=classes&detailType=class&detailId=${item.id}`}>{item.name}</Link><div className="text-xs text-slate-500">{item.academic_year}</div></td><td className={td}>{item.manager_name}</td><td className={td}>{item.student_count}</td><td className={td}>{item.session_count}</td><td className={td}>{item.submission_count}</td><td className={td}>{item.judged_submission_count}</td><td className={td}>{percent(item.accepted_ratio)}<div className="text-xs text-slate-500">{item.accepted_submission_count} bài</div></td><td className={td}>{item.latest_activity_at ? new Date(item.latest_activity_at).toLocaleString("vi-VN") : "—"}</td></tr>) : query.data.exams.map((item) => <tr key={item.id}><td className={td}><Link className="font-semibold text-blue-600" to={`/admin?tab=exams&detailType=exam&detailId=${item.id}`}>{item.title}</Link></td><td className={td}>{item.manager_name}</td><td className={td}><span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">{item.status}</span></td><td className={td}>{item.assigned_class_count}</td><td className={td}>{item.participant_count}</td><td className={td}>{item.session_count}</td><td className={td}>{item.submission_count}</td><td className={td}>{item.judged_submission_count}</td><td className={td}>{percent(item.accepted_ratio)}<div className="text-xs text-slate-500">{item.accepted_submission_count} bài</div></td><td className={td}>{item.latest_activity_at ? new Date(item.latest_activity_at).toLocaleString("vi-VN") : "—"}</td></tr>)}
        </tbody>
      </table></div>
      {(groupBy === "class" ? query.data.classes.length : query.data.exams.length) === 0 && <p className="p-6 text-slate-500">Chưa có dữ liệu phù hợp với bộ lọc.</p>}
      {pages > 1 && <nav aria-label="Phân trang thống kê" className="flex items-center gap-3 p-4"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button><span className="text-sm">Trang {page} / {pages}</span><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</Button></nav>}
      </Card>
    </>}
  </div>;
}
