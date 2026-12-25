import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, BarChart3, BookOpen, Braces, ClipboardCheck, GraduationCap, LoaderCircle } from "lucide-react";
import { Link } from "react-router";
import { api, call } from "../../api/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { difficultyLabel } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";

const shortcuts = [
  { to: "/practice", label: "Bài tập", description: "Luyện tập lập trình", icon: BookOpen, tone: "blue" },
  { to: "/student/exams", label: "Kỳ thi", description: "Xem các kỳ thi của bạn", icon: ClipboardCheck, tone: "violet" },
  { to: "/classes", label: "Lớp của tôi", description: "Theo dõi lớp học", icon: GraduationCap, tone: "teal" },
  { to: "/student/progress", label: "Tiến độ", description: "Xem lịch sử học tập", icon: BarChart3, tone: "amber" },
];

export function StudentHomePage() {
  const problems = useQuery({
    queryKey: ["student-home", "problems"],
    queryFn: () => call(api.GET("/api/v1/my/practice/problems", { params: { query: { page: 1, size: 5 } } })),
  });

  return <div className="spnc-student-home space-y-5">
    <header className="student-dashboard-heading"><div><h2>Học tập của tôi</h2><p>Mở bài tập, kỳ thi và theo dõi tiến độ học tập.</p></div><Link to="/practice" className="student-primary-link">Luyện tập <ArrowRight size={16} /></Link></header>
    <section aria-labelledby="student-shortcuts-title" className="space-y-3">
      <div className="spnc-section-heading"><div><p>Lối tắt</p><h3 id="student-shortcuts-title">Bạn muốn học gì hôm nay?</h3></div></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map(({ to, label, description, icon: Icon, tone }) => <Link key={to} to={to} className="spnc-shortcut-card group" data-tone={tone}>
          <span className="spnc-shortcut-icon"><Icon size={20} aria-hidden="true" /></span>
          <ArrowUpRight className="spnc-shortcut-arrow" size={17} aria-hidden="true" />
          <strong>{label}</strong>
          <span>{description}</span>
        </Link>)}
      </div>
    </section>
    <Card className="spnc-practice-card gap-0 overflow-hidden">
      <CardHeader className="flex flex-wrap items-start justify-between gap-4">
        <div><CardTitle>Bài tập luyện tập</CardTitle><CardDescription className="mt-1">Những bài tập sẵn sàng để bạn bắt đầu.</CardDescription></div>
        <Link className="spnc-practice-all" to="/practice">Xem tất cả <ArrowRight size={16} aria-hidden="true" /></Link>
      </CardHeader>
      <CardContent>
        {problems.isPending && <LoaderCircle className="animate-spin text-blue-600" size={20} role="status" aria-label="Đang tải bài tập" />}
        <ErrorAlert error={problems.error} />
        <div className="spnc-practice-list">
          {problems.data?.items.map((item) => <div className="spnc-practice-row" key={item.id}>
            <Link className="spnc-practice-title" to={`/practice/problems/${item.id}`}><span className="spnc-practice-mark"><Braces size={16} aria-hidden="true" /></span>{item.title}</Link>
            {item.difficulty && <span className="spnc-difficulty-badge">{difficultyLabel[item.difficulty]}</span>}
          </div>)}
        </div>
        {problems.data?.total === 0 && <p className="spnc-practice-empty">Chưa có bài tập để luyện. <Link to="/classes">Xem lớp của tôi</Link></p>}
      </CardContent>
    </Card>
  </div>;
}
