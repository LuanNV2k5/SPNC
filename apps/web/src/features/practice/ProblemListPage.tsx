import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, call } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { difficultyLabel, languageLabel, t } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";

const PAGE_SIZE = 20;
type Difficulty = "EASY" | "MEDIUM" | "HARD";
type Language = "CPP17" | "PYTHON3";

export function ProblemListPage() {
  const [page, setPage] = useState(1);
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const [language, setLanguage] = useState<Language | "">("");
  const q = useQuery({
    queryKey: ["practice-problems", page, difficulty || null, language || null],
    queryFn: () => call(api.GET("/api/v1/my/practice/problems", {
      params: { query: { page, size: PAGE_SIZE, difficulty: difficulty || undefined, language: language || undefined } },
    })),
  });
  const totalPages = Math.ceil((q.data?.total ?? 0) / PAGE_SIZE);
  const selectClass = "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/10";
  return <div className="space-y-6">
    <PageHeader eyebrow="Không gian sinh viên" title={t.practice.title} description="Chọn bài phù hợp với trình độ và bắt đầu một phiên luyện tập mới." />
    <Card>
      <CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle>Bộ lọc bài tập</CardTitle><CardDescription className="mt-1">Tìm bài theo độ khó và ngôn ngữ bạn muốn luyện.</CardDescription></div><span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">{q.data?.total ?? 0} bài</span></div></CardHeader>
      <CardContent><div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2"><label htmlFor="practice-difficulty" className="text-sm font-semibold">{t.practice.difficulty}</label><select id="practice-difficulty" className={selectClass} value={difficulty} onChange={(event) => { setDifficulty(event.target.value as Difficulty | ""); setPage(1); }}><option value="">{t.practice.all}</option>{Object.entries(difficultyLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-2"><label htmlFor="practice-language" className="text-sm font-semibold">{t.practice.language}</label><select id="practice-language" className={selectClass} value={language} onChange={(event) => { setLanguage(event.target.value as Language | ""); setPage(1); }}><option value="">{t.practice.all}</option>{Object.entries(languageLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      </div></CardContent>
    </Card>
    {q.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải bài tập"><LoaderCircle className="animate-spin text-blue-600" /></div>}
    <ErrorAlert error={q.error} />
    {q.data && q.data.items.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center"><p className="font-semibold">{t.practice.empty}</p><p className="mt-1 text-sm text-slate-500">Thử thay đổi bộ lọc hoặc tham gia thêm lớp học.</p></div>}
    {q.data && q.data.items.length > 0 && <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm" data-testid="problem-table">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-4">{t.practice.columns.title}</th><th className="px-6 py-4">{t.practice.columns.difficulty}</th><th className="px-6 py-4">{t.practice.columns.languages}</th><th className="px-6 py-4"><span className="sr-only">Thao tác</span></th></tr></thead>
      <tbody className="divide-y divide-slate-100">{q.data.items.map((p) => <tr key={p.id} className="hover:bg-slate-50/70">
        <td className="px-6 py-4"><div className="font-semibold text-slate-900">{p.title}</div><div className="mt-1 text-xs text-slate-500">Sẵn sàng luyện tập</div></td>
        <td className="px-6 py-4">{p.difficulty ? <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{difficultyLabel[p.difficulty] ?? p.difficulty}</span> : "—"}</td>
        <td className="px-6 py-4"><div className="flex flex-wrap gap-1">{p.supported_languages.map((l) => <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700" key={l}>{languageLabel[l] ?? l}</span>)}</div></td>
        <td className="px-6 py-4"><Button asChild size="sm" variant="outline"><Link to={`/practice/problems/${p.id}`}>{t.practice.open}</Link></Button></td>
      </tr>)}</tbody>
    </table></div></Card>}
    {totalPages > 1 && <nav className="flex items-center gap-3" aria-label="Phân trang bài tập"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button><span className="text-sm text-slate-600">Trang {page} / {totalPages}</span><Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button></nav>}
  </div>;
}
