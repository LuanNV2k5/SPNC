import { LoaderCircle } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { LiveBadge } from "./LiveBadge";
import { useLive } from "./LiveProvider";
import { getClass, keys, listAllAttention, listAttention, listMembers, removeMember, rotateInvite, updateClass } from "./teacherApi";
import { ListPager } from "./ListPager";
import { StatisticsPanel } from "./StatisticsPanel";

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN") : "—");

export function ClassPage() {
  const { classId = "" } = useParams();
  const qc = useQueryClient();
  const live = useLive();
  const [attentionPage, setAttentionPage] = useState(1);
  const [memberPage, setMemberPage] = useState(1);
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => live.watch(classId), [live, classId]);

  const klass = useQuery({ queryKey: keys.klass(classId), queryFn: () => getClass(classId) });
  const attention = useQuery({ queryKey: keys.attention(classId, attentionPage), queryFn: () => listAttention(classId, attentionPage) });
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
      <Card><CardContent className="space-y-3 pt-6"><form onSubmit={(event: FormEvent) => { event.preventDefault(); update.mutate(); }} className="grid items-end gap-4 sm:grid-cols-[5fr_3fr_4fr]"><div className="space-y-2"><label htmlFor="class-edit-name" className="text-sm font-semibold">Tên lớp</label><Input id="class-edit-name" value={name} onChange={(event) => setName(event.currentTarget.value)} required /></div><div className="space-y-2"><label htmlFor="class-edit-year" className="text-sm font-semibold">Năm học</label><Input id="class-edit-year" value={year} onChange={(event) => setYear(event.currentTarget.value)} required /></div><Button type="submit" disabled={update.isPending}>Lưu thông tin lớp</Button></form><ErrorAlert error={update.error} /></CardContent></Card>
      <Card><CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6"><div><p className="text-xs font-semibold uppercase text-slate-500">{tt.classes.inviteCode}</p><code className="mt-1 block text-lg font-bold" data-testid="invite-code">{klass.data.invite_code}</code></div><div className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(klass.data.invite_code).then(() => setCopied(true))}>{copied ? "✓" : tt.classes.copy}</Button><Button size="sm" variant="outline" disabled={rotate.isPending} onClick={() => window.confirm(tt.classes.rotateConfirm) && rotate.mutate()}>{tt.classes.rotate}</Button></div></CardContent></Card>
      <ErrorAlert error={rotate.error} />
      <Tabs defaultValue="attention">
        <TabsList><TabsTrigger value="attention">{tt.klass.attention} {attention.data && attention.data.total > 0 && <span className="ml-1">{attention.data.total}</span>}</TabsTrigger><TabsTrigger value="roster">{tt.klass.roster}</TabsTrigger><TabsTrigger value="statistics">Thống kê</TabsTrigger></TabsList>
        <TabsContent value="attention">
          <Card className="gap-0 overflow-hidden">
          <ErrorAlert error={attention.error} />
          {attention.data && attention.data.items.length === 0 && <div className="p-12 text-center"><p className="font-semibold">{tt.klass.noAttention}</p><p className="mt-1 text-sm text-slate-500">Không có tín hiệu mới cần xử lý.</p></div>}
          {attention.data && attention.data.items.length > 0 && (
            <>
            <div className="hidden overflow-x-auto xl:block"><table className="w-full min-w-[640px] table-fixed text-left text-sm" data-testid="attention-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="w-[27%] p-4">{tt.klass.fullName}</th><th className="w-[38%] p-4">{tt.klass.newSignals}</th><th className="w-[22%] p-4">{tt.klass.latest}</th><th className="w-[13%] p-4">Thao tác</th></tr></thead><tbody className="divide-y divide-slate-100">
                {attention.data.items.map((a) => (
                  <tr key={a.student_id}>
                    <td className="break-words p-4">{a.full_name} <span className="text-xs text-slate-500">{a.username}</span></td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(a.counts_by_type).map(([type, n]) => (
                          <span key={type} className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">
                            {tt.signalType[type] ?? type}: {n}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="break-words p-4">{fmt(a.latest_detected_at)}</td>
                    <td className="p-4">
                      <Button asChild size="sm"><Link to={studentLink(a.student_id)}>
                        {tt.klass.view}
                      </Link></Button>
                    </td>
                  </tr>
                ))}
              </tbody></table></div>
            <div className="space-y-3 p-3 xl:hidden">
              {attention.data.items.map((a) => (
                <article key={a.student_id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{a.full_name}</p>
                      <p className="mt-0.5 break-all text-xs text-slate-500">{a.username}</p>
                    </div>
                    <Button asChild size="sm" className="shrink-0"><Link to={studentLink(a.student_id)}>{tt.klass.view}</Link></Button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {Object.entries(a.counts_by_type).map(([type, n]) => (
                      <span key={type} className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">
                        {tt.signalType[type] ?? type}: {n}
                      </span>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">Gần nhất · {fmt(a.latest_detected_at)}</p>
                </article>
              ))}
            </div>
            </>
          )}
          </Card>
          {attention.data && <ListPager total={attention.data.total} page={attentionPage} onChange={setAttentionPage} />}
        </TabsContent>
        <TabsContent value="roster">
          <Card className="gap-0 overflow-hidden">
          <ErrorAlert error={members.error} />
          {members.data && members.data.items.length === 0 && <p className="p-6 text-slate-500">{tt.klass.noMembers}</p>}
          {members.data && members.data.items.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm" data-testid="roster-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{[tt.klass.fullName, tt.klass.username, tt.klass.joinedAt, "Tín hiệu mới", "Thao tác"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
                {members.data.items.map((m) => (
                  <tr key={m.student_id}>
                    <td className="p-4">{m.full_name ?? "—"}</td>
                    <td className="p-4">{m.username ?? m.student_id}</td>
                    <td className="p-4">{fmt(m.created_at)}</td>
                    <td className="p-4">{rosterAttention.isPending ? "Đang tải…" : rosterAttention.error ? "Không tải được" : (() => { const found = rosterAttention.data?.find((item) => item.student_id === m.student_id); return found ? <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">Cần chú ý · {found.new_signal_count}</span> : "—"; })()}</td>
                    <td className="p-4">
                      <Button asChild size="sm" variant="outline"><Link to={studentLink(m.student_id)}>
                        {tt.klass.view}
                      </Link></Button>
                      <Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => { if (window.confirm(`Loại ${m.full_name ?? m.username ?? "học sinh"} khỏi lớp?`)) remove.mutate(m.student_id); }}>Loại khỏi lớp</Button>
                    </td>
                  </tr>
                ))}
              </tbody></table></div>
          )}
          </Card>
          <ErrorAlert error={remove.error} />
          {members.data && <ListPager total={members.data.total} page={memberPage} onChange={setMemberPage} />}
        </TabsContent>
        <TabsContent value="statistics"><StatisticsPanel scope="class" id={classId} /></TabsContent>
      </Tabs>
    </div>
  );
}
