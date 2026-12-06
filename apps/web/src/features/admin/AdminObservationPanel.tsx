import { LoaderCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { api, call, type Schemas } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { ErrorAlert } from "../../ui/ErrorAlert";

const size = 20;
type Tab = "sessions" | "signals";
const selectClass = "h-11 w-full rounded-xl border border-input bg-white px-3 text-sm";
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-2"><span className="block text-sm font-semibold">{label}</span>{children}</label>;
}
function Pager({ page, total, onChange, label }: { page: number; total: number; onChange: (value: number) => void; label: string }) {
  const pages = Math.ceil(total / size);
  if (pages <= 1) return null;
  return <nav aria-label={label} className="flex items-center gap-2 p-3"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trang trước</Button><span className="text-sm">{page} / {pages}</span><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onChange(page + 1)}>Trang sau</Button></nav>;
}

export function AdminObservationPanel() {
  const [tab, setTab] = useState<Tab>("sessions");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [classSearch, setClassSearch] = useState("");
  const [classPage, setClassPage] = useState(1);
  const [classId, setClassId] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState<{ value: string; label: string } | null>(null);
  const [sessionStatus, setSessionStatus] = useState<string | null>(null);
  const [signalStatus, setSignalStatus] = useState<string | null>(null);
  const [signalType, setSignalType] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const classes = useQuery({
    queryKey: ["admin", "observation", "class-options", classSearch, classPage],
    queryFn: () => call(api.GET("/api/v1/admin/classes", { params: { query: { page: classPage, size, search: classSearch || undefined } } })),
  });
  const query = useQuery({
    queryKey: ["admin", "observation", tab, page, search, classId, sessionStatus, signalStatus, signalType],
    queryFn: async () => tab === "sessions"
      ? call(api.GET("/api/v1/admin/observation/sessions", { params: { query: {
        page, size, search: search || undefined, class_id: classId || undefined,
        session_status: sessionStatus || undefined,
      } } }))
      : call(api.GET("/api/v1/admin/observation/signals", { params: { query: {
        page, size, search: search || undefined, class_id: classId || undefined,
        signal_status: signalStatus || undefined, signal_type: signalType || undefined,
      } } })),
  });
  const sessionQuery = useQuery({
    queryKey: ["admin", "observation", "timeline", selected],
    queryFn: () => call(api.GET("/api/v1/admin/observation/sessions/{session_id}/timeline", { params: { path: { session_id: selected! }, query: { skip: 0, limit: 500 } } })),
    enabled: selected !== null,
  });
  const exportTrace = async () => {
    if (!selected || !sessionQuery.data) return;
    const first = sessionQuery.data;
    const events = [...first.events];
    for (let skip = first.events.length; skip < first.total_events; skip += 1000) {
      const next = await call(api.GET("/api/v1/admin/observation/sessions/{session_id}/timeline", {
        params: { path: { session_id: selected }, query: { skip, limit: 1000 } },
      }));
      events.push(...next.events);
    }
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), session: first.session,
      state: first.state, events, signals: first.signals, snapshots: first.snapshots }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `spnc-trace-${selected}.json`; link.click();
    URL.revokeObjectURL(url);
  };
  const data = query.data as Schemas["AdminSessionList"] | Schemas["AdminSignalList"] | undefined;
  const classOptions = [
    ...(selectedClass && !classes.data?.items.some((item) => item.id === selectedClass.value) ? [selectedClass] : []),
    ...(classes.data?.items.map((item) => ({ value: item.id, label: `${item.name} · ${item.academic_year} · ${item.owner_full_name ?? item.owner_username ?? ""}` })) ?? []),
  ];
  const resetList = () => { setPage(1); setSelected(null); };
  return <div className="space-y-4">
    <p className="text-sm text-slate-500">Quan sát phiên học và tín hiệu trên toàn hệ thống. Dữ liệu chỉ đọc; file xuất gồm sự kiện trace, tín hiệu và tham chiếu snapshot, không gồm kết quả hay input/output bài chạy.</p>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Tìm học sinh hoặc bài tập"><Input placeholder="Tên, tài khoản, tiêu đề bài" value={search} onChange={(e) => { setSearch(e.currentTarget.value); resetList(); }} /></Field><Field label="Loại dữ liệu"><select className={selectClass} value={tab} onChange={(e) => { setTab(e.currentTarget.value as Tab); setPage(1); setSelected(null); }}><option value="sessions">Phiên học</option><option value="signals">Tín hiệu</option></select></Field></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Field label="Tìm lớp"><Input placeholder="Tên lớp, năm học, người quản lý" value={classSearch} onChange={(e) => { setClassSearch(e.currentTarget.value); setClassPage(1); }} /></Field><Field label="Lọc theo lớp"><select className={selectClass} value={classId ?? ""} disabled={classes.isPending} onChange={(e) => { const value = e.currentTarget.value || null; setClassId(value); setSelectedClass(value ? classOptions.find((item) => item.value === value) ?? null : null); resetList(); }}><option value="">Tất cả lớp</option>{classOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>{classes.data && <Pager page={classPage} total={classes.data.total} onChange={setClassPage} label="Trang kết quả lớp" />}</div>
    {tab === "sessions" ? <Field label="Trạng thái phiên"><select className={selectClass} value={sessionStatus ?? ""} onChange={(e) => { setSessionStatus(e.currentTarget.value || null); resetList(); }}><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="ENDED">Đã kết thúc</option><option value="ABANDONED">Đã bỏ dở</option></select></Field> : <div className="grid gap-3 sm:grid-cols-2"><Field label="Loại tín hiệu"><select className={selectClass} value={signalType ?? ""} onChange={(e) => { setSignalType(e.currentTarget.value || null); resetList(); }}><option value="">Mọi loại</option><option value="IDLE_DETECTED">Không hoạt động</option><option value="REPEATED_FAILURE">Nhiều lần chưa đạt</option><option value="FAST_FIRST_CODE">Bắt đầu viết nhanh</option><option value="LOC_ANOMALY">Biến động số dòng</option></select></Field><Field label="Trạng thái tín hiệu"><select className={selectClass} value={signalStatus ?? ""} onChange={(e) => { setSignalStatus(e.currentTarget.value || null); resetList(); }}><option value="">Mọi trạng thái</option><option value="NEW">Mới</option><option value="ACKNOWLEDGED">Đã ghi nhận</option><option value="DISMISSED">Đã bỏ qua</option></select></Field></div>}
    <ErrorAlert error={classes.error ?? query.error} />
    {query.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải quan sát"><LoaderCircle className="animate-spin text-blue-600" /></div> : data && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{(tab === "sessions" ? ["Học sinh", "Lớp", "Bài tập / kỳ thi", "Trạng thái", "Hoạt động gần nhất", "Tín hiệu"] : ["Thời điểm", "Học sinh", "Lớp", "Tín hiệu", "Trạng thái", "Bài tập"]).map((heading) => <th className="p-4" key={heading}>{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
      {tab === "sessions" ? (data as Schemas["AdminSessionList"]).items.map((item) => <tr key={item.id}><td className="p-4"><button className="font-semibold text-blue-600" onClick={() => setSelected(item.id)}>{item.student_name}</button><p className="text-xs text-slate-500">{item.username}</p></td><td className="p-4">{item.class_names.join(", ") || "—"}</td><td className="p-4">{item.problem_title}<p className="text-xs text-slate-500">{item.context === "EXAM" ? item.exam_title ?? "Kỳ thi" : "Luyện tập"}</p></td><td className="p-4">{item.status}</td><td className="p-4">{item.latest_activity_at ? new Date(item.latest_activity_at).toLocaleString("vi-VN") : "—"}</td><td className="p-4">{item.signal_count}</td></tr>) : (data as Schemas["AdminSignalList"]).items.map((item) => <tr key={item.id}><td className="p-4">{new Date(item.detected_at).toLocaleString("vi-VN")}</td><td className="p-4"><button className="font-semibold text-blue-600" onClick={() => { setSelected(item.session_id); setTab("sessions"); }}>{item.student_name}</button><p className="text-xs text-slate-500">{item.username}</p></td><td className="p-4">{item.class_names.join(", ") || "—"}</td><td className="p-4">{item.signal_type}</td><td className="p-4">{item.status}</td><td className="p-4">{item.problem_title}</td></tr>)}
    </tbody></table></div>{data.items.length === 0 && <p className="p-6 text-slate-500">Chưa có {tab === "sessions" ? "phiên học" : "tín hiệu"} phù hợp.</p>}<Pager total={data.total} page={page} onChange={setPage} label="Phân trang quan sát" /></Card>}
    {selected && <Card><CardHeader><div className="flex flex-wrap justify-between gap-3"><div><CardTitle>Timeline phiên học</CardTitle><p className="break-all text-xs text-slate-500">{selected}</p></div><div className="flex gap-2"><Button variant="outline" onClick={() => void exportTrace()} disabled={!sessionQuery.data}>Xuất trace JSON</Button><Button variant="ghost" onClick={() => setSelected(null)}>Đóng</Button></div></div></CardHeader><CardContent className="space-y-4"><ErrorAlert error={sessionQuery.error} />{sessionQuery.isPending ? <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải timeline" /> : sessionQuery.data && <><p className="text-sm">{sessionQuery.data.session.student_name} · {sessionQuery.data.session.problem_title} · {sessionQuery.data.total_events} sự kiện · {sessionQuery.data.signals.length} tín hiệu</p>{sessionQuery.data.signals.length > 0 && <div><h3 className="font-semibold">Tín hiệu của phiên</h3><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr>{["Thời điểm", "Loại", "Trạng thái", "Bằng chứng"].map((h) => <th className="p-3" key={h}>{h}</th>)}</tr></thead><tbody>{sessionQuery.data.signals.map((signal) => <tr key={signal.id}><td className="p-3">{new Date(signal.detected_at).toLocaleString("vi-VN")}</td><td className="p-3">{signal.signal_type}</td><td className="p-3">{signal.status}</td><td className="max-w-[360px] break-all p-3 text-xs">{JSON.stringify(signal.evidence)}</td></tr>)}</tbody></table></div></div>}{sessionQuery.data.events.length === 0 ? <p className="rounded-xl bg-slate-100 p-4">Phiên chưa có trace hoặc trace đã hết hạn lưu.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{["#", "Thời điểm", "Sự kiện", "Chi tiết"].map((h) => <th className="p-3" key={h}>{h}</th>)}</tr></thead><tbody>{sessionQuery.data.events.map((event) => <tr key={event.id}><td className="p-3">{event.sequence_number}</td><td className="p-3">{new Date(event.server_timestamp).toLocaleString("vi-VN")}</td><td className="p-3">{event.event_type}</td><td className="max-w-[380px] break-all p-3 text-xs">{JSON.stringify(event.payload)}</td></tr>)}</tbody></table></div>}<p className="text-xs text-slate-500">Đang hiển thị tối đa 500 sự kiện. File JSON bao gồm toàn bộ trace phân trang, tín hiệu và tham chiếu snapshot.</p></>}</CardContent></Card>}
  </div>;
}
