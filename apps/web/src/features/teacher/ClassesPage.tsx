import { BookOpenCheck, ClipboardCheck, LibraryBig, Plus, UsersRound } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useAuth } from "../auth/AuthContext";
import { listProblems } from "./problemApi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { createClass, keys, listAllClasses, listClasses, listClassAssignments, listExams, listMembers, type Klass } from "./teacherApi";
import { ListPager } from "./ListPager";

export function ClassesPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const classes = useQuery({ queryKey: keys.classes(page), queryFn: () => listClasses(page) });
  const exams = useQuery({ queryKey: keys.exams(1), queryFn: () => listExams(1) });
  const problems = useQuery({ queryKey: ["t", "problems", "teacher-home-count"], queryFn: () => listProblems({ page: 1 }) });
  const allStudentCount = useQuery({
    queryKey: ["t", "teacher-home-all-students"],
    queryFn: async () => {
      const allClasses = await listAllClasses();
      const rosters = await Promise.all(allClasses.items.map(async (klass) => {
        const first = await listMembers(klass.id, 1);
        const members = [...first.items];
        for (let nextPage = 2; members.length < first.total; nextPage++) {
          const next = await listMembers(klass.id, nextPage);
          if (!next.items.length) break;
          members.push(...next.items);
        }
        return members.map((member) => member.student_id);
      }));
      return new Set(rosters.flat()).size;
    },
  });
  const classIds = classes.data?.items.map(item => item.id).join(",") ?? "";
  const overview = useQuery({
    queryKey: ["t", "teacher-home-overview", classIds],
    enabled: !!classes.data,
    queryFn: async () => Promise.all((classes.data?.items ?? []).map(async (klass) => {
      const [members, assignments] = await Promise.all([listMembers(klass.id, 1), listClassAssignments(klass.id)]);
      return { class_id: klass.id, student_count: members.total, assignment_count: assignments.items.length };
    })),
  });
  const overviewByClass = new Map((overview.data ?? []).map(item => [item.class_id, item]));
  const [name, setName] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const create = useMutation({
    mutationFn: () => createClass(name, year),
    onSuccess: () => {
      setName(""); setPage(1); setShowCreateForm(false);
      void qc.invalidateQueries({ queryKey: keys.classes() });
      void qc.invalidateQueries({ queryKey: ["t", "teacher-home-overview"] });
    },
  });
  const submit = (event: FormEvent) => { event.preventDefault(); create.mutate(); };

  return <div className="teacher-dashboard space-y-7">
    <section className="teacher-dashboard-heading">
      <div><p className="text-xs font-bold uppercase tracking-[.12em] text-blue-700">Không gian giảng viên</p><h2>Bảng điều khiển</h2><p>Chào mừng trở lại, {user?.full_name}. Theo dõi lớp học và mở nhanh công cụ giảng dạy.</p></div>
      <div className="teacher-dashboard-actions">
        <Button asChild variant="outline"><Link to="/teacher/problems"><LibraryBig size={16} />Kho đề</Link></Button>
        <Button asChild variant="outline"><Link to="/teacher/exams"><ClipboardCheck size={16} />Kỳ thi</Link></Button>
        <Button type="button" onClick={() => setShowCreateForm(value => !value)}><Plus size={17} />{showCreateForm ? "Đóng tạo lớp" : "Tạo lớp"}</Button>
      </div>
    </section>

    <ErrorAlert error={classes.error ?? exams.error ?? problems.error ?? overview.error ?? allStudentCount.error} />
    <section className="teacher-dashboard-metrics" aria-label="Tổng quan giảng dạy">
      <DashboardMetric to="#lop-cua-toi" icon={<UsersRound size={18} />} label="Lớp của tôi" value={classes.isPending ? "…" : classes.data?.total ?? 0} tone="blue" />
      <DashboardMetric to="/teacher/students" icon={<UsersRound size={18} />} label="Tổng sinh viên của tôi" value={allStudentCount.isPending ? "…" : allStudentCount.error ? "—" : allStudentCount.data ?? 0} tone="cyan" />
      <DashboardMetric to="/teacher/exams" icon={<ClipboardCheck size={18} />} label="Kỳ thi đang diễn ra" value={exams.isPending ? "…" : exams.data?.items.filter(exam => exam.status === "ONGOING").length ?? 0} tone="green" />
      <DashboardMetric to="/teacher/problems" icon={<BookOpenCheck size={18} />} label="Đề trong kho" value={problems.isPending ? "…" : problems.data?.total ?? 0} tone="violet" />
    </section>

    <section id="lop-cua-toi" className="space-y-4 scroll-mt-24">
      <div className="teacher-dashboard-section-head"><div><h3>Lớp của bạn</h3><p>Mở một lớp để xem sinh viên, bài tập và thống kê.</p></div><span className="teacher-dashboard-count">{classes.data?.total ?? 0} lớp</span></div>
      {classes.isPending && <p className="py-8 text-center text-sm text-slate-500" role="status">Đang tải lớp học…</p>}
      {classes.data?.items.length === 0 && <Card><CardContent className="py-10 text-center"><p className="font-semibold">Chưa có lớp học</p><p className="mt-1 text-sm text-slate-500">Tạo lớp mới để bắt đầu quản lý sinh viên và giao bài.</p></CardContent></Card>}
      {classes.data?.items.length ? <div className="teacher-dashboard-classes">{classes.data.items.map((klass: Klass) => <TeacherClassCard key={klass.id} klass={klass} students={overviewByClass.get(klass.id)?.student_count} assignments={overviewByClass.get(klass.id)?.assignment_count} />)}</div> : null}
      {classes.data && <ListPager total={classes.data.total} page={page} onChange={setPage} />}
    </section>

    {showCreateForm && <Card id="tao-lop" className="teacher-create-class-card"><CardContent className="space-y-4 pt-6"><div className="flex items-start justify-between gap-3"><div><h3 className="text-lg font-bold">Tạo lớp học mới</h3><p className="mt-1 text-sm text-slate-500">Mã tham gia sẽ được tạo tự động sau khi lưu.</p></div><Button type="button" variant="ghost" size="sm" onClick={() => setShowCreateForm(false)}>Đóng</Button></div><form onSubmit={submit} className="grid items-end gap-4 sm:grid-cols-[minmax(220px,1fr)_160px_auto]"><div className="space-y-2"><label htmlFor="class-name" className="text-sm font-semibold">Tên lớp</label><Input id="class-name" value={name} onChange={event => setName(event.currentTarget.value)} required name="class_name" /></div><div className="space-y-2"><label htmlFor="academic-year" className="text-sm font-semibold">Năm học</label><Input id="academic-year" value={year} onChange={event => setYear(event.currentTarget.value)} required name="academic_year" /></div><Button type="submit" disabled={create.isPending}><Plus size={16} />{create.isPending ? "Đang tạo…" : "Tạo lớp"}</Button></form><ErrorAlert error={create.error} /></CardContent></Card>}
  </div>;
}

function DashboardMetric({ to, icon, label, value, tone }: { to: string; icon: ReactNode; label: string; value: string | number; tone: "blue" | "cyan" | "green" | "violet" }) {
  return <Link to={to} className="teacher-dashboard-metric-link" aria-label={`${label}: ${value}`}><Card className="teacher-dashboard-metric"><CardContent className="flex items-center gap-4 pt-5"><span className={`teacher-dashboard-icon ${tone}`}>{icon}</span><div className="min-w-0"><p className="text-2xl font-bold leading-none">{value}</p><p className="mt-1 text-sm text-slate-500">{label}</p></div></CardContent></Card></Link>;
}

function TeacherClassCard({ klass, students, assignments }: { klass: Klass; students?: number; assignments?: number }) {
  return <Card className="teacher-class-card"><CardContent className="space-y-4 pt-5"><div className="flex items-start gap-3"><span className="teacher-class-avatar">{klass.name.trim().charAt(0).toUpperCase()}</span><div className="min-w-0 flex-1"><h4 className="truncate font-bold">{klass.name}</h4><p className="mt-1 text-xs text-slate-500">Năm học {klass.academic_year}</p></div></div><div className="teacher-class-mini-stats"><div><strong>{assignments ?? "—"}</strong><span>Bài đã giao</span></div><div><strong>{students ?? "…"}</strong><span>Sinh viên</span></div><div><strong>{klass.invite_code}</strong><span>Mã tham gia</span></div></div><div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3"><span className="text-xs text-slate-500">{assignments ? "Có bài cần theo dõi" : "Chưa có bài đã giao"}</span><Button asChild size="sm"><Link to={`/teacher/classes/${klass.id}`}>Mở lớp</Link></Button></div></CardContent></Card>;
}
