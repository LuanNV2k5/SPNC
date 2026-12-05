import { useQuery } from "@tanstack/react-query";
import { BookOpen, GraduationCap, ClipboardCheck, BarChart3, LoaderCircle } from "lucide-react";
import { Link } from "react-router";
import { api, call } from "../../api/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { difficultyLabel } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";

const shortcuts = [
  { to: "/practice", label: "Bài tập", description: "Luyện tập lập trình", icon: BookOpen },
  { to: "/student/exams", label: "Kỳ thi", description: "Xem các kỳ thi của bạn", icon: ClipboardCheck },
  { to: "/classes", label: "Lớp của tôi", description: "Theo dõi lớp học", icon: GraduationCap },
  { to: "/student/progress", label: "Tiến độ", description: "Xem lịch sử học tập", icon: BarChart3 },
];

export function StudentHomePage() {
  const problems = useQuery({
    queryKey: ["student-home", "problems"],
    queryFn: () => call(api.GET("/api/v1/my/practice/problems", { params: { query: { page: 1, size: 5 } } })),
  });

  return <div className="space-y-6">
    <div>
      <p className="mb-2 text-sm font-semibold text-blue-600">KHÔNG GIAN HỌC TẬP</p>
      <h2 className="text-3xl font-bold tracking-tight text-slate-900">Chào mừng bạn trở lại</h2>
      <p className="mt-2 text-base text-slate-500">Tiếp tục luyện tập và theo dõi hành trình học lập trình của bạn.</p>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {shortcuts.map(({ to, label, description, icon: Icon }) => <Link key={to} to={to} className="group rounded-2xl border border-slate-200 bg-white p-5 text-inherit shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md">
        <span className="mb-4 grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon size={21} /></span>
        <strong className="block text-base text-slate-900">{label}</strong>
        <span className="mt-1 block text-sm text-slate-500">{description}</span>
      </Link>)}
    </div>
    <Card>
      <CardHeader className="flex flex-wrap items-start justify-between gap-4">
        <div><CardTitle>Bài tập luyện tập</CardTitle><CardDescription className="mt-1">Những bài tập sẵn sàng để bạn bắt đầu.</CardDescription></div>
        <Link className="rounded-lg px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50" to="/practice">Xem tất cả bài tập</Link>
      </CardHeader>
      <CardContent>
        {problems.isPending && <LoaderCircle className="animate-spin text-blue-600" size={20} role="status" aria-label="Đang tải bài tập" />}
        <ErrorAlert error={problems.error} />
        <div className="divide-y divide-slate-100">
          {problems.data?.items.map((item) => <div className="flex flex-wrap items-center justify-between gap-3 py-4" key={item.id}>
            <Link className="font-semibold text-slate-800 hover:text-blue-600" to={`/practice/problems/${item.id}`}>{item.title}</Link>
            {item.difficulty && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{difficultyLabel[item.difficulty]}</span>}
          </div>)}
        </div>
        {problems.data?.total === 0 && <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">Chưa có bài tập để luyện. <Link className="font-semibold text-blue-600" to="/classes">Xem lớp của tôi</Link></p>}
      </CardContent>
    </Card>
  </div>;
}
