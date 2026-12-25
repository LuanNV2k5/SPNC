import { LoaderCircle, MessageSquareText, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { LiveBadge } from "./LiveBadge";
import { useLive } from "./LiveProvider";
import { getClass, keys, listAllAttention, listMembers, removeMember, rotateInvite, updateClass } from "./teacherApi";
import { ListPager } from "./ListPager";
import { StatisticsPanel } from "./StatisticsPanel";
import { ClassAssignmentsPanel } from "./ClassAssignmentsPanel";

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN") : "—");

export function ClassPage() {
  const { classId = "" } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const initialTab = requestedTab && ["attention", "roster", "assignments", "statistics"].includes(requestedTab) ? requestedTab : "roster";
  const qc = useQueryClient();
  const live = useLive();
  const [memberPage, setMemberPage] = useState(1);
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => live.watch(classId), [live, classId]);

  const klass = useQuery({ queryKey: keys.klass(classId), queryFn: () => getClass(classId) });
  const members = useQuery({ queryKey: keys.members(classId, memberPage), queryFn: () => listMembers(classId, memberPage) });
  const rosterAttention = useQuery({ queryKey: [...keys.attention(classId), "roster"], queryFn: () => listAllAttention(classId) });
  useEffect(() => { if (klass.data) { setName(klass.data.name); setYear(klass.data.academic_year); } }, [klass.data]);
  const update = useMutation({ mutationFn: () => updateClass(classId, { name: name.trim(), academic_year: year.trim() }), onSuccess: () => { setNotice("Đã cập nhật thông tin lớp."); void qc.invalidateQueries({ queryKey: keys.klass(classId) }); void qc.invalidateQueries({ queryKey: keys.classes() }); } });
  const remove = useMutation({ mutationFn: (studentId: string) => removeMember(classId, studentId), onSuccess: () => { setNotice("Đã loại học sinh khỏi lớp."); void qc.invalidateQueries({ queryKey: keys.members(classId) }); void qc.invalidateQueries({ queryKey: keys.attention(classId) }); } });
  const rotate = useMutation({
    mutationFn: () => rotateInvite(classId),
    onSuccess: () => {
      setNotice("Đã tạo mã tham gia mới.");
      void qc.invalidateQueries({ queryKey: keys.klass(classId) });
      void qc.invalidateQueries({ queryKey: keys.classes() });
    },
  });
  const studentLink = (studentId: string) => `/teacher/classes/${classId}/students/${studentId}`;

  if (klass.isPending) return <div className="flex justify-center py-20" role="status" aria-label="Đang tải lớp học"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (!klass.data) return <ErrorAlert error={klass.error} />;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Chi tiết lớp học" title={klass.data.name} description={`Năm học ${klass.data.academic_year} · Theo dõi học sinh cần hỗ trợ theo thời gian thực.`} action={<LiveBadge />} />
      {notice && <div role="status" className="flex justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}<button aria-label="Đóng thông báo" onClick={() => setNotice("")}>✕</button></div>}
      <Tabs defaultValue={initialTab === "attention" ? "roster" : initialTab}>
        <TabsList className="class-detail-tabs-list">
          <TabsTrigger className="class-detail-tab" value="roster">{tt.klass.roster}<span className="class-tab-count">{members.data?.total ?? "—"}</span>{(rosterAttention.data?.length ?? 0) > 0 && <span className="class-tab-attention">{rosterAttention.data?.length} cần chú ý</span>}</TabsTrigger>
          <TabsTrigger className="class-detail-tab" value="assignments">Bài tập</TabsTrigger>
          <TabsTrigger className="class-detail-tab" value="statistics">Thống kê</TabsTrigger>
        </TabsList>
      <div className="class-detail-layout">
        <aside className="class-detail-side" aria-label="Thông tin lớp học">
          <Card><CardContent className="space-y-5 pt-6">
            <div><h3 className="text-lg font-bold">Thông tin lớp</h3><p className="mt-1 text-sm text-slate-500">Chỉnh sửa và cập nhật thông tin hiển thị của lớp.</p></div>
            <form onSubmit={(event: FormEvent) => { event.preventDefault(); update.mutate(); }} className="space-y-4">
              <div className="space-y-2"><label htmlFor="class-edit-name" className="text-sm font-semibold">Tên lớp</label><Input id="class-edit-name" value={name} onChange={(event) => setName(event.currentTarget.value)} required maxLength={120} /></div>
              <div className="space-y-2"><label htmlFor="class-edit-year" className="text-sm font-semibold">Năm học</label><Input id="class-edit-year" value={year} onChange={(event) => setYear(event.currentTarget.value)} required maxLength={32} /></div>
              <Button type="submit" className="w-full" disabled={update.isPending}>{update.isPending ? "Đang cập nhật…" : "Cập nhật thông tin lớp"}</Button>
            </form>
            <ErrorAlert error={update.error} />
            <div className="border-t pt-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{tt.classes.inviteCode}</p><code className="mt-2 block break-all rounded-xl bg-slate-50 px-3 py-3 text-lg font-bold" data-testid="invite-code">{klass.data.invite_code}</code><div className="mt-3 flex gap-2"><Button className="flex-1" size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(klass.data.invite_code).then(() => setCopied(true))}>{copied ? "Đã sao chép" : tt.classes.copy}</Button><Button size="sm" variant="ghost" disabled={rotate.isPending} onClick={() => window.confirm(tt.classes.rotateConfirm) && rotate.mutate()}>{rotate.isPending ? "Đang đổi…" : "Đổi mã"}</Button></div><ErrorAlert error={rotate.error} /></div>
          </CardContent></Card>
          <Card><CardContent className="space-y-3 pt-5"><h4 className="font-semibold">Tổng quan lớp</h4><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xl font-bold">{members.data?.total ?? "—"}</p><p className="text-xs text-slate-500">Học sinh</p></div><div className="rounded-xl bg-amber-50 p-3"><p className="text-xl font-bold text-amber-800">{rosterAttention.data?.length ?? "—"}</p><p className="text-xs text-amber-800">Cần chú ý</p></div></div><p className="text-xs text-slate-500">Thông tin lớp được đồng bộ sau khi bấm cập nhật.</p></CardContent></Card>
        </aside>
        <section className="class-detail-main" aria-label="Nội dung lớp học">
        <TabsContent value="roster">
          <Card className="class-roster-card gap-0 overflow-hidden">
          <div className="class-roster-card-head"><div><h3>Học sinh</h3><p>Danh sách thành viên và tín hiệu mới của lớp.</p></div><span>{members.data?.total ?? "—"} sinh viên</span></div>
          <ErrorAlert error={members.error} />
          {members.data && members.data.items.length === 0 && <p className="p-6 text-slate-500">{tt.klass.noMembers}</p>}
          {members.data && members.data.items.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm" data-testid="roster-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{[tt.klass.fullName, tt.klass.username, tt.klass.joinedAt, "Tín hiệu mới", "Thao tác"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
                {members.data.items.map((m) => (
                  <tr key={m.student_id} className="cursor-pointer transition-colors hover:bg-blue-50/60 focus-visible:bg-blue-50/60" tabIndex={0} aria-label={`Chọn sinh viên ${m.full_name ?? m.username ?? ""}`} onClick={() => navigate(studentLink(m.student_id))} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); navigate(studentLink(m.student_id)); } }}>
                    <td className="p-4">{m.full_name ?? "—"}</td>
                    <td className="p-4">{m.username ?? m.student_id}</td>
                    <td className="p-4">{fmt(m.created_at)}</td>
                    <td className="p-4">{rosterAttention.isPending ? <span className="text-slate-500">Đang tải…</span> : rosterAttention.error ? <span className="text-slate-500">Không tải được</span> : (() => { const found = rosterAttention.data?.find((item) => item.student_id === m.student_id); return found ? <div className="flex max-w-[260px] flex-wrap gap-1.5" aria-label={`${found.new_signal_count} tín hiệu cần chú ý`}>{Object.entries(found.counts_by_type).map(([type, count]) => <span key={type} className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">{tt.signalType[type] ?? type} · {count}</span>)}</div> : <span className="text-slate-400">—</span>; })()}</td>
                    <td className="p-4"><div className="flex flex-wrap items-center gap-2">
                      <Button type="button" size="icon" className="size-9" variant="outline" disabled title="Nhắn tin chưa khả dụng" aria-label={`Nhắn tin cho ${m.full_name ?? m.username ?? "học sinh"}`}><MessageSquareText size={16} /></Button>
                      <Button type="button" size="icon" className="size-9" variant="outline" disabled={remove.isPending} title="Loại khỏi lớp" aria-label={`Loại ${m.full_name ?? m.username ?? "học sinh"} khỏi lớp`} onClick={(event) => { event.stopPropagation(); if (window.confirm(`Loại ${m.full_name ?? m.username ?? "học sinh"} khỏi lớp?`)) remove.mutate(m.student_id); }}><Trash2 size={16} /></Button>
                    </div></td>
                  </tr>
                ))}
              </tbody></table></div>
          )}
          </Card>
          <ErrorAlert error={remove.error} />
          {members.data && <ListPager total={members.data.total} page={memberPage} onChange={setMemberPage} />}
        </TabsContent>
        <TabsContent value="assignments"><ClassAssignmentsPanel classId={classId} /></TabsContent>
        <TabsContent value="statistics"><StatisticsPanel scope="class" id={classId} /></TabsContent>
        </section>
      </div>
      </Tabs>
    </div>
  );
}
