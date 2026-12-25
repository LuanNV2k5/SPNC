import { Search, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { ListPager } from "./ListPager";
import { listAllClasses, listMembers, teacherPageSize, type Klass } from "./teacherApi";

type RosterEntry = {
  studentId: string;
  fullName: string;
  username: string;
  classes: Array<{ id: string; name: string; joinedAt: string }>;
};

async function loadTeacherStudents(): Promise<RosterEntry[]> {
  const classes = await listAllClasses();
  const rosters = await Promise.all(classes.items.map(async (klass: Klass) => {
    const first = await listMembers(klass.id, 1);
    const members = [...first.items];
    for (let page = 2; members.length < first.total; page++) {
      const next = await listMembers(klass.id, page);
      if (!next.items.length) break;
      members.push(...next.items);
    }
    return { klass, members };
  }));

  const byStudent = new Map<string, RosterEntry>();
  for (const { klass, members } of rosters) {
    for (const member of members) {
      const entry = byStudent.get(member.student_id) ?? {
        studentId: member.student_id,
        fullName: member.full_name ?? member.username ?? "Sinh viên",
        username: member.username ?? "—",
        classes: [],
      };
      entry.classes.push({ id: klass.id, name: klass.name, joinedAt: member.created_at });
      byStudent.set(member.student_id, entry);
    }
  }
  return [...byStudent.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, "vi"));
}

export function TeacherStudentsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const students = useQuery({ queryKey: ["t", "teacher-all-students"], queryFn: loadTeacherStudents });
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("vi");
    if (!query) return students.data ?? [];
    return (students.data ?? []).filter(student =>
      student.fullName.toLocaleLowerCase("vi").includes(query) ||
      student.username.toLocaleLowerCase("vi").includes(query) ||
      student.classes.some(klass => klass.name.toLocaleLowerCase("vi").includes(query)),
    );
  }, [students.data, search]);
  const pageItems = filtered.slice((page - 1) * teacherPageSize, page * teacherPageSize);

  return <div className="space-y-6">
    <PageHeader eyebrow="Không gian giảng viên" title="Tất cả sinh viên" description="Danh sách sinh viên trong các lớp do bạn quản lý. Mỗi sinh viên chỉ xuất hiện một lần." action={<Button asChild variant="outline"><Link to="/teacher/classes">Quay lại lớp của tôi</Link></Button>} />
    <ErrorAlert error={students.error} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 rounded-xl border bg-white px-4 py-3"><span className="rounded-xl bg-cyan-50 p-2 text-cyan-700"><UsersRound size={20} /></span><div><p className="text-xl font-bold">{students.isPending ? "…" : students.data?.length ?? 0}</p><p className="text-xs text-slate-500">Sinh viên duy nhất trong các lớp</p></div></div>
      <label className="relative w-full sm:max-w-sm"><span className="sr-only">Tìm sinh viên hoặc lớp</span><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} /><Input className="pl-9" value={search} onChange={event => { setSearch(event.currentTarget.value); setPage(1); }} placeholder="Tìm tên, tên đăng nhập hoặc lớp…" /></label>
    </div>
    <Card className="gap-0 overflow-hidden">
      <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Sinh viên</th><th className="p-4">Tên đăng nhập</th><th className="p-4">Lớp đang tham gia</th><th className="p-4">Tham gia từ</th></tr></thead><tbody className="divide-y divide-slate-100">
        {students.isPending && <tr><td className="p-8 text-center text-slate-500" colSpan={4}>Đang tải danh sách sinh viên…</td></tr>}
        {students.data && pageItems.length === 0 && <tr><td className="p-8 text-center text-slate-500" colSpan={4}>{search ? "Không tìm thấy sinh viên phù hợp." : "Các lớp của bạn chưa có sinh viên."}</td></tr>}
        {pageItems.map(student => {
          const firstClass = student.classes[0];
          const earliestJoin = student.classes.map(item => item.joinedAt).sort()[0];
          return <tr key={student.studentId} className="cursor-pointer transition-colors hover:bg-blue-50/60 focus-visible:bg-blue-50/60" tabIndex={0} aria-label={`Mở hồ sơ ${student.fullName}`} onClick={() => firstClass && navigate(`/teacher/classes/${firstClass.id}/students/${student.studentId}`)} onKeyDown={event => { if ((event.key === "Enter" || event.key === " ") && firstClass) { event.preventDefault(); navigate(`/teacher/classes/${firstClass.id}/students/${student.studentId}`); } }}>
            <td className="p-4 font-semibold">{student.fullName}</td>
            <td className="p-4 text-slate-600">{student.username}</td>
            <td className="p-4"><div className="flex flex-wrap gap-1.5">{student.classes.map(klass => <Link key={klass.id} onClick={event => event.stopPropagation()} to={`/teacher/classes/${klass.id}?tab=roster`} className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100">{klass.name}</Link>)}</div></td>
            <td className="p-4 text-slate-600">{earliestJoin ? new Date(earliestJoin).toLocaleDateString("vi-VN") : "—"}</td>
          </tr>;
        })}
      </tbody></table></div>
      {filtered.length > teacherPageSize && <CardContent className="p-0"><ListPager total={filtered.length} page={page} onChange={setPage} /></CardContent>}
    </Card>
  </div>;
}
