import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { api, call, type Schemas } from "../../api/client";
import { Button as UiButton } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { LoaderCircle } from "lucide-react";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { useAuth } from "../auth/AuthContext";
import { AdminObservationPanel } from "./AdminObservationPanel";
import { AdminStatisticsPanel } from "./AdminStatisticsPanel";

const pageSize = 20;
const auditActions: Record<string, string> = { USER_CREATED: "Tạo tài khoản", USER_ROLE_CHANGED: "Đổi vai trò", USER_STATUS_CHANGED: "Đổi trạng thái tài khoản", USER_PASSWORD_RESET: "Đặt lại mật khẩu", EXAM_CANCELLED: "Hủy kỳ thi", EXAM_ADMIN_CANCELLED: "Quản trị hủy kỳ thi", RETENTION_HOLD_CHANGED: "Đổi trạng thái giữ dữ liệu", SYSTEM_SETTING_CHANGED: "Đổi cấu hình hệ thống", CONFIG_CHANGED: "Đổi cấu hình", RETENTION_PURGE: "Xóa dữ liệu hết hạn" };
const targetNames: Record<string, string> = { USER: "Tài khoản", CLASS: "Lớp", EXAM: "Kỳ thi", SETTING: "Cấu hình" };
type Tab = "overview" | "users" | "classes" | "exams" | "audit" | "settings" | "observation" | "statistics";
const adminGet = <T,>(p: Promise<{ data?: T; error?: unknown; response: Response }>) => call(p);

const adminApi = {
  summary: () => adminGet(api.GET("/api/v1/admin/dashboard/summary")),
  users: (page: number) => adminGet(api.GET("/api/v1/admin/users", { params: { query: { page, size: pageSize } } })),
  classes: (page: number) => adminGet(api.GET("/api/v1/admin/classes", { params: { query: { page, size: pageSize } } })),
  exams: (page: number) => adminGet(api.GET("/api/v1/admin/exams", { params: { query: { page, size: pageSize } } })),
  audit: (page: number) => adminGet(api.GET("/api/v1/admin/audit-logs", { params: { query: { page, size: pageSize } } })),
  user: (id: string) => adminGet(api.GET("/api/v1/admin/users/{user_id}", { params: { path: { user_id: id } } })),
  klass: (id: string) => adminGet(api.GET("/api/v1/admin/classes/{class_id}", { params: { path: { class_id: id } } })),
  exam: (id: string) => adminGet(api.GET("/api/v1/admin/exams/{exam_id}", { params: { path: { exam_id: id } } })),
  settings: () => adminGet(api.GET("/api/v1/admin/settings")),
  createUser: (body: Schemas["AdminUserCreateRequest"]) => adminGet(api.POST("/api/v1/admin/users", { body })),
  updateUser: (id: string, body: Schemas["AdminUserPatchRequest"]) => adminGet(api.PATCH("/api/v1/admin/users/{user_id}", { params: { path: { user_id: id } }, body })),
  resetPassword: (id: string, temporary_password: string) => adminGet(api.POST("/api/v1/admin/users/{user_id}/reset-password", { params: { path: { user_id: id } }, body: { temporary_password } })),
  updateSettings: (body: Schemas["AdminSettingsPatchRequest"]) => adminGet(api.PATCH("/api/v1/admin/settings", { body })),
  cancelExam: (id: string) => adminGet(api.PATCH("/api/v1/admin/exams/{exam_id}/cancel", { params: { path: { exam_id: id } } })),
  setHold: (id: string, hold: boolean, reason: string) => adminGet(api.PUT("/api/v1/admin/exams/{exam_id}/retention-hold", { params: { path: { exam_id: id } }, body: { hold, reason } })),
};

const keys = {
  all: ["admin"] as const,
  summary: ["admin", "summary"] as const,
  users: (page: number) => ["admin", "users", page] as const,
  classes: (page: number) => ["admin", "classes", page] as const,
  exams: (page: number) => ["admin", "exams", page] as const,
  audit: (page: number) => ["admin", "audit", page] as const,
  settings: ["admin", "settings"] as const,
};

function Pager({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  const pages = Math.ceil(total / pageSize);
  return pages > 1 ? <nav aria-label="Phân trang" className="flex items-center gap-3 p-4"><UiButton size="sm" variant="outline" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trang trước</UiButton><span className="text-sm">Trang {page} / {pages}</span><UiButton size="sm" variant="outline" disabled={page >= pages} onClick={() => onChange(page + 1)}>Trang sau</UiButton></nav> : null;
}

export function AdminPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab | null) ?? "overview";
  const selectTab = (value: string | null) => setParams(value && value !== "overview" ? { tab: value } : {});
  const detailType = params.get("detailType"); const detailId = params.get("detailId");
  return <div className="space-y-6">
    <PageHeader eyebrow="Quản trị hệ thống" title="Tổng quan" description="Quản lý tài khoản, lớp, kỳ thi và cấu hình trong môi trường local." />
    {detailType && detailId && <DetailPanel type={detailType} id={detailId} onClose={() => setParams({ tab })} />}
    <Tabs value={tab} onValueChange={selectTab}>
      <div className="overflow-x-auto"><TabsList className="w-max flex-nowrap">
        <TabsTrigger value="overview">Tổng quan</TabsTrigger><TabsTrigger value="users">Tài khoản</TabsTrigger><TabsTrigger value="classes">Lớp học</TabsTrigger><TabsTrigger value="exams">Kỳ thi</TabsTrigger><TabsTrigger value="statistics">Thống kê</TabsTrigger><TabsTrigger value="observation">Quan sát</TabsTrigger><TabsTrigger value="audit">Nhật ký</TabsTrigger><TabsTrigger value="settings">Cấu hình</TabsTrigger>
      </TabsList></div>
      <TabsContent value="overview"><Overview /></TabsContent>
      <TabsContent value="users"><Users /></TabsContent>
      <TabsContent value="classes"><Classes /></TabsContent>
      <TabsContent value="exams"><Exams /></TabsContent>
      <TabsContent value="observation"><AdminObservationPanel /></TabsContent>
      <TabsContent value="statistics"><AdminStatisticsPanel /></TabsContent>
      <TabsContent value="audit"><Audit /></TabsContent>
      <TabsContent value="settings"><Settings /></TabsContent>
    </Tabs>
  </div>;
}

function DetailPanel({ type, id, onClose }: { type: string; id: string; onClose: () => void }) {
  const valid = type === "user" || type === "class" || type === "exam";
  const q = useQuery({ queryKey: ["admin", "detail", type, id], queryFn: async (): Promise<Schemas["AdminUserDetailResponse"] | Schemas["AdminClassDetailResponse"] | Schemas["AdminExamDetailResponse"]> => type === "user" ? await adminApi.user(id) : type === "class" ? await adminApi.klass(id) : await adminApi.exam(id), enabled: valid });
  if (!valid) return null;
  return <Card><CardContent className="space-y-4 pt-6"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Chi tiết {type === "user" ? "tài khoản" : type === "class" ? "lớp học" : "kỳ thi"}</h3><UiButton size="sm" variant="outline" onClick={onClose}>Đóng</UiButton></div>{q.isPending && <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải chi tiết" />}<ErrorAlert error={q.error} />{q.data && <div className="space-y-1">{"username" in q.data && <><p>Họ tên: {q.data.full_name}</p><p>Tên đăng nhập: {q.data.username}</p><p>Email: {q.data.email}</p><p>Vai trò: {q.data.role}</p></>}{"academic_year" in q.data && <><p>Lớp: {q.data.name}</p><p>Năm học: {q.data.academic_year}</p><p>Người quản lý: {q.data.owner_full_name ?? q.data.owner_username ?? q.data.owner_id}</p></>}{"start_time" in q.data && <><p>Kỳ thi: {q.data.title}</p><p>Trạng thái: {q.data.status}</p><p>Bắt đầu: {new Date(q.data.start_time).toLocaleString("vi-VN")}</p><p>Kết thúc: {new Date(q.data.end_time).toLocaleString("vi-VN")}</p></>}</div>}</CardContent></Card>;
}

function Overview() {
  const q = useQuery({ queryKey: keys.summary, queryFn: adminApi.summary });
  if (q.isPending) return <div className="flex justify-center py-12" role="status" aria-label="Đang tải tổng quan"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  return <div className="space-y-4"><ErrorAlert error={q.error} />{q.data && <>
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <Metric label="Tài khoản" value={q.data.total_users} />
      <Metric label="Quản trị" value={Number(q.data.users_by_role.ADMIN ?? 0)} />
      <Metric label="Giáo viên" value={Number(q.data.users_by_role.TEACHER ?? 0)} />
      <Metric label="Học sinh" value={Number(q.data.users_by_role.STUDENT ?? 0)} />
      <Metric label="Lớp học" value={q.data.total_classes} />
      <Metric label="Kỳ thi" value={q.data.total_exams} />
    </div>
    <Card><CardHeader><CardTitle>Nhật ký gần đây</CardTitle></CardHeader><CardContent><p className="text-sm text-slate-500">{q.data.recent_audit_count} thao tác được ghi nhận trong khoảng thời gian gần đây.</p></CardContent></Card>
  </>}</div>;
}

function Metric({ label, value }: { label: string; value: number }) {
  return <Card><CardContent className="pt-6"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>;
}

function Users() {
  const { user: currentUser } = useAuth();
  const qc = useQueryClient(); const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: keys.users(page), queryFn: () => adminApi.users(page) });
  const [username, setUsername] = useState(""); const [email, setEmail] = useState(""); const [name, setName] = useState(""); const [password, setPassword] = useState(""); const [role, setRole] = useState<string | null>("STUDENT");
  const [handoff, setHandoff] = useState<{ username: string; password: string } | null>(null);
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);
  const [resetPassword, setResetPassword] = useState(""); const [resetConfirmation, setResetConfirmation] = useState("");
  const [resetHandoff, setResetHandoff] = useState<{ username: string; password: string } | null>(null);
  const [accountNotice, setAccountNotice] = useState("");
  const create = useMutation({ mutationFn: () => adminApi.createUser({ username, email, full_name: name, password, role: role ?? "STUDENT" }), onSuccess: (created) => { setHandoff({ username: created.username, password }); setUsername(""); setEmail(""); setName(""); setPassword(""); void qc.invalidateQueries({ queryKey: keys.all }); } });
  const update = useMutation({ mutationFn: ({ id, role: nextRole, status }: { id: string; username: string; role?: string; status?: string }) => adminApi.updateUser(id, { role: nextRole, status }), onSuccess: (_, variables) => { setAccountNotice(`Đã cập nhật tài khoản ${variables.username}.`); void qc.invalidateQueries({ queryKey: keys.all }); } });
  const reset = useMutation({ mutationFn: () => adminApi.resetPassword(resetTarget!.id, resetPassword), onSuccess: () => { setResetHandoff({ username: resetTarget!.username, password: resetPassword }); setResetTarget(null); setResetPassword(""); setResetConfirmation(""); void qc.invalidateQueries({ queryKey: keys.all }); } });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  const selectClass = "h-10 w-full rounded-lg border border-input bg-white px-3 text-sm";
  return <div className="space-y-4">
    <Card><CardHeader><CardTitle>Tạo tài khoản</CardTitle></CardHeader><CardContent><form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><label htmlFor="admin-username" className="text-sm font-semibold">Tên đăng nhập</label><Input id="admin-username" value={username} onChange={(e) => setUsername(e.currentTarget.value)} required /></div>
      <div className="space-y-2"><label htmlFor="admin-email" className="text-sm font-semibold">Email</label><Input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} required /></div>
      <div className="space-y-2"><label htmlFor="admin-name" className="text-sm font-semibold">Họ tên</label><Input id="admin-name" value={name} onChange={(e) => setName(e.currentTarget.value)} required /></div>
      <div className="space-y-2"><label htmlFor="admin-password" className="text-sm font-semibold">Mật khẩu tạm</label><Input id="admin-password" type="password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required minLength={12} /></div>
      <div className="space-y-2"><label htmlFor="admin-role" className="text-sm font-semibold">Vai trò</label><select id="admin-role" className={selectClass} value={role ?? "STUDENT"} onChange={(e) => setRole(e.currentTarget.value)}><option value="TEACHER">Giáo viên</option><option value="STUDENT">Học sinh</option></select></div>
    </div><p className="text-xs text-slate-500">Tài khoản mới phải đổi mật khẩu ở lần đăng nhập đầu tiên.</p><UiButton type="submit" disabled={create.isPending}>Tạo tài khoản</UiButton><ErrorAlert error={create.error} /></form></CardContent></Card>
    {handoff && <div role="status" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><div className="flex justify-between"><strong>Tài khoản đã tạo</strong><button type="button" aria-label="Đóng thông báo" onClick={() => setHandoff(null)}>✕</button></div><p>Chia sẻ mật khẩu tạm cho {handoff.username}: <code>{handoff.password}</code></p><UiButton size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(handoff.password)}>Sao chép mật khẩu</UiButton><p className="text-xs">Mật khẩu này chỉ được giữ tạm trong trang hiện tại; tài khoản cần đổi khi đăng nhập lần đầu.</p></div>}
    {accountNotice && <div role="status" className="flex justify-between rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{accountNotice}<button type="button" aria-label="Đóng thông báo" onClick={() => setAccountNotice("")}>✕</button></div>}
    {resetHandoff && <div role="status" className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"><div className="flex justify-between"><strong>Đã đặt lại mật khẩu</strong><button type="button" aria-label="Đóng thông báo" onClick={() => setResetHandoff(null)}>✕</button></div><p>Mật khẩu tạm của {resetHandoff.username}: <code>{resetHandoff.password}</code></p><UiButton size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(resetHandoff.password)}>Sao chép mật khẩu</UiButton><p className="text-xs">Phiên đăng nhập cũ đã bị thu hồi. Tài khoản sẽ phải đổi mật khẩu khi đăng nhập lại.</p></div>}
    {resetTarget && <Card><CardContent className="pt-6"><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (resetPassword === resetConfirmation) reset.mutate(); }}><h3 className="font-semibold">Đặt lại mật khẩu cho {resetTarget.username}</h3><div className="space-y-2"><label htmlFor="reset-password" className="text-sm font-semibold">Mật khẩu tạm mới</label><Input id="reset-password" type="password" value={resetPassword} onChange={(event) => setResetPassword(event.currentTarget.value)} required minLength={12} maxLength={72} autoComplete="new-password" /></div><div className="space-y-2"><label htmlFor="reset-confirm" className="text-sm font-semibold">Nhập lại mật khẩu tạm</label><Input id="reset-confirm" type="password" value={resetConfirmation} onChange={(event) => setResetConfirmation(event.currentTarget.value)} required minLength={12} maxLength={72} autoComplete="new-password" />{resetConfirmation && resetPassword !== resetConfirmation && <p role="alert" className="text-sm text-red-600">Mật khẩu nhập lại chưa khớp</p>}</div><p className="text-xs text-slate-500">Người dùng phải đổi mật khẩu sau lần đăng nhập tiếp theo. Các phiên hiện tại sẽ bị thu hồi.</p><div className="flex gap-2"><UiButton type="submit" disabled={reset.isPending || resetPassword.length < 12 || resetPassword.length > 72 || resetPassword !== resetConfirmation}>Đặt lại mật khẩu</UiButton><UiButton type="button" variant="outline" onClick={() => { setResetTarget(null); setResetPassword(""); setResetConfirmation(""); reset.reset(); }}>Hủy</UiButton></div><ErrorAlert error={reset.error} /></form></CardContent></Card>}
    <ErrorAlert error={q.error ?? update.error} />{q.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải tài khoản"><LoaderCircle className="animate-spin text-blue-600" /></div> : q.data && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Tài khoản", "Email", "Vai trò", "Trạng thái", "Thao tác"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{q.data.items.map((u) => <tr key={u.id}><td className="p-4"><Link className="font-semibold text-blue-600" to={`/admin?tab=users&detailType=user&detailId=${u.id}`}>{u.full_name}</Link><p className="text-xs text-slate-500">{u.username}</p></td><td className="p-4">{u.email}</td><td className="p-4"><select aria-label={`Vai trò của ${u.username}`} className={selectClass} value={u.role} disabled={u.id === currentUser?.id || update.isPending} onChange={(event) => { const nextRole = event.currentTarget.value; if (nextRole !== u.role && window.confirm(`Đổi vai trò của ${u.username} thành ${nextRole}?`)) update.mutate({ id: u.id, username: u.username, role: nextRole }); }}><option value="ADMIN">Quản trị</option><option value="TEACHER">Giáo viên</option><option value="STUDENT">Học sinh</option></select></td><td className="p-4">{u.status === "ACTIVE" ? "Hoạt động" : u.status === "LOCKED" ? "Đã khóa" : "Đang chờ"}</td><td className="p-4"><div className="flex gap-2"><UiButton size="sm" variant="outline" disabled={u.id === currentUser?.id || reset.isPending} onClick={() => { setResetTarget({ id: u.id, username: u.username }); setResetHandoff(null); reset.reset(); }}>Đặt lại mật khẩu</UiButton><UiButton size="sm" variant="ghost" disabled={u.id === currentUser?.id || update.isPending} onClick={() => { const nextStatus = u.status === "ACTIVE" ? "LOCKED" : "ACTIVE"; if (window.confirm(`${nextStatus === "LOCKED" ? "Khóa" : "Mở khóa"} tài khoản ${u.username}?`)) update.mutate({ id: u.id, username: u.username, status: nextStatus }); }}>{u.status === "ACTIVE" ? "Khóa" : "Mở khóa"}</UiButton></div></td></tr>)}</tbody></table></div>{q.data.items.length === 0 && <p className="p-6 text-slate-500">Chưa có tài khoản.</p>}<Pager total={q.data.total} page={page} onChange={setPage} /></Card>}
  </div>;
}

function Classes() {
  const [page, setPage] = useState(1); const q = useQuery({ queryKey: keys.classes(page), queryFn: () => adminApi.classes(page) });
  return <div className="space-y-4"><ErrorAlert error={q.error} />{q.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải lớp học"><LoaderCircle className="animate-spin text-blue-600" /></div> : q.data && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Lớp", "Năm học", "Người quản lý", "Trạng thái"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{q.data.items.map((c) => <tr key={c.id}><td className="p-4"><Link className="font-semibold text-blue-600" to={`/admin?tab=classes&detailType=class&detailId=${c.id}`}>{c.name}</Link></td><td className="p-4">{c.academic_year}</td><td className="p-4"><Link className="text-blue-600" to={`/admin?tab=classes&detailType=user&detailId=${c.owner_id}`}>{c.owner_full_name ?? c.owner_username ?? c.owner_id}</Link></td><td className="p-4">{c.is_active ? "Hoạt động" : "Đã đóng"}</td></tr>)}</tbody></table></div>{q.data.items.length === 0 && <p className="p-6 text-slate-500">Chưa có lớp học.</p>}<Pager total={q.data.total} page={page} onChange={setPage} /></Card>}</div>;
}

function Exams() {
  const qc = useQueryClient(); const [page, setPage] = useState(1); const q = useQuery({ queryKey: keys.exams(page), queryFn: () => adminApi.exams(page) });
  const cancel = useMutation({ mutationFn: (id: string) => adminApi.cancelExam(id), onSuccess: () => void qc.invalidateQueries({ queryKey: keys.all }) });
  const [holdTarget, setHoldTarget] = useState<{ id: string; title: string; value: boolean } | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const hold = useMutation({ mutationFn: ({ id, value, reason }: { id: string; value: boolean; reason: string }) => adminApi.setHold(id, value, reason), onSuccess: () => { setNotice("Đã cập nhật trạng thái giữ dữ liệu."); setHoldTarget(null); setReason(""); void qc.invalidateQueries({ queryKey: keys.all }); } });
  return <div className="space-y-4"><p className="text-sm text-slate-500">Các thao tác hủy và giữ dữ liệu chỉ hiện khi trạng thái kỳ thi cho phép.</p><ErrorAlert error={q.error ?? cancel.error ?? hold.error} />
    {notice && <div role="status" className="flex justify-between rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{notice}<button type="button" aria-label="Đóng thông báo" onClick={() => setNotice("")}>✕</button></div>}
    {holdTarget && <Card><CardContent className="pt-6"><form className="space-y-4" onSubmit={(event) => { event.preventDefault(); const trimmed = reason.trim(); if (trimmed) hold.mutate({ id: holdTarget.id, value: holdTarget.value, reason: trimmed }); }}><h3 className="font-semibold">{holdTarget.value ? "Giữ" : "Bỏ giữ"} dữ liệu kỳ thi “{holdTarget.title}”</h3><div className="space-y-2"><label htmlFor="hold-reason" className="text-sm font-semibold">Lý do thực hiện</label><textarea id="hold-reason" className="min-h-24 w-full rounded-xl border border-input bg-white p-3 text-sm" value={reason} onChange={(event) => setReason(event.currentTarget.value)} required maxLength={500} placeholder="Nhập lý do cụ thể" /></div><div className="flex gap-2"><UiButton type="submit" disabled={!reason.trim() || hold.isPending}>Xác nhận</UiButton><UiButton type="button" variant="outline" onClick={() => { setHoldTarget(null); setReason(""); }}>Hủy</UiButton></div></form></CardContent></Card>}
    {q.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải kỳ thi"><LoaderCircle className="animate-spin text-blue-600" /></div> : q.data && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Kỳ thi", "Thời gian", "Trạng thái", "Giữ dữ liệu", "Thao tác"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{q.data.items.map((e) => <tr key={e.id}><td className="p-4"><Link className="font-semibold text-blue-600" to={`/admin?tab=exams&detailType=exam&detailId=${e.id}`}>{e.title}</Link></td><td className="p-4">{new Date(e.start_time).toLocaleString("vi-VN")}</td><td className="p-4"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">{e.status}</span></td><td className="p-4">{e.retention_hold ? "Có" : "Không"}</td><td className="p-4"><div className="flex gap-2"><UiButton size="sm" variant="ghost" disabled={!(["DRAFT", "SCHEDULED"].includes(e.status)) || cancel.isPending} onClick={() => { if (window.confirm(`Hủy kỳ thi “${e.title}”?`)) cancel.mutate(e.id); }}>Hủy</UiButton><UiButton size="sm" variant="outline" disabled={hold.isPending} onClick={() => { setHoldTarget({ id: e.id, title: e.title, value: !e.retention_hold }); setReason(""); }}>{e.retention_hold ? "Bỏ giữ" : "Giữ dữ liệu"}</UiButton></div></td></tr>)}</tbody></table></div>{q.data.items.length === 0 && <p className="p-6 text-slate-500">Chưa có kỳ thi.</p>}<Pager total={q.data.total} page={page} onChange={setPage} /></Card>}
  </div>;
}

function Audit() {
  const [page, setPage] = useState(1); const q = useQuery({ queryKey: keys.audit(page), queryFn: () => adminApi.audit(page) });
  return <div className="space-y-4"><ErrorAlert error={q.error} />{q.isPending ? <div className="flex justify-center py-12" role="status" aria-label="Đang tải nhật ký"><LoaderCircle className="animate-spin text-blue-600" /></div> : q.data && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Thời điểm", "Người thực hiện", "Thao tác", "Đối tượng", "Mã yêu cầu"].map((heading) => <th key={heading} className="p-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{q.data.items.map((a) => <tr key={a.id}><td className="p-4">{new Date(a.timestamp).toLocaleString("vi-VN")}</td><td className="p-4">{a.actor_id ? <Link className="text-blue-600" to={`/admin?tab=audit&detailType=user&detailId=${a.actor_id}`}>{a.actor_full_name ?? a.actor_username ?? a.actor_id}</Link> : "Hệ thống"}</td><td className="p-4">{auditActions[a.action] ?? a.action}</td><td className="p-4">{a.target_id && ["USER", "CLASS", "EXAM"].includes(a.target_type ?? "") ? <Link className="text-blue-600" to={`/admin?tab=audit&detailType=${a.target_type!.toLowerCase()}&detailId=${a.target_id}`}>{targetNames[a.target_type ?? ""] ?? a.target_type} · {a.target_id}</Link> : targetNames[a.target_type ?? ""] ?? a.target_type ?? "—"}</td><td className="p-4">{a.request_id ?? "—"}</td></tr>)}</tbody></table></div>{q.data.items.length === 0 && <p className="p-6 text-slate-500">Chưa có thao tác nào.</p>}<Pager total={q.data.total} page={page} onChange={setPage} /></Card>}</div>;
}

function Settings() {
  const qc = useQueryClient(); const q = useQuery({ queryKey: keys.settings, queryFn: adminApi.settings });
  const [retention, setRetention] = useState<number | string>(0); const [idle, setIdle] = useState<number | string>(0);
  useEffect(() => { if (q.data) { setRetention(q.data.retention_days); setIdle(q.data.idle_threshold_minutes); } }, [q.data]);
  const save = useMutation({ mutationFn: () => adminApi.updateSettings({ retention_days: Number(retention), idle_threshold_minutes: Number(idle) }), onSuccess: () => void qc.invalidateQueries({ queryKey: keys.settings }) });
  return <div className="space-y-4"><ErrorAlert error={q.error ?? save.error} /><Card><CardHeader><CardTitle>Cấu hình vận hành</CardTitle></CardHeader><CardContent className="space-y-4">{q.isPending ? <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải cấu hình" /> : q.data && <><div className="space-y-2"><label htmlFor="retention-days" className="text-sm font-semibold">Số ngày lưu trace</label><Input id="retention-days" type="number" min={30} value={retention} onChange={(e) => setRetention(e.currentTarget.value)} /></div><div className="space-y-2"><label htmlFor="idle-minutes" className="text-sm font-semibold">Ngưỡng không hoạt động (phút)</label><Input id="idle-minutes" type="number" min={1} max={60} value={idle} onChange={(e) => setIdle(e.currentTarget.value)} /></div><p className="text-xs text-slate-500">Ngưỡng không hoạt động chỉ áp dụng cho phiên mới.</p><div className="flex flex-wrap gap-2"><UiButton disabled={save.isPending} onClick={() => save.mutate()}>Lưu cấu hình</UiButton><UiButton variant="outline" onClick={() => { setRetention(q.data.retention_days); setIdle(q.data.idle_threshold_minutes); }}>Khôi phục</UiButton></div></>}</CardContent></Card></div>;
}
