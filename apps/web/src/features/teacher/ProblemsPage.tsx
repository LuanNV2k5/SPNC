import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { difficultyLabel, languageLabel, tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { deleteProblem, listProblems, problemKeys, type ProblemFilters } from "./problemApi";

const PAGE_SIZE = 20;
const selectClass = "h-11 w-full rounded-xl border border-input bg-white px-3 text-sm";

export function ProblemsPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [difficulty, setDifficulty] = useState<ProblemFilters["difficulty"]>();
  const [language, setLanguage] = useState<ProblemFilters["language"]>();
  const [visibility, setVisibility] = useState<ProblemFilters["visibility"]>();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedSearch(search), 300); return () => window.clearTimeout(timer); }, [search]);
  const filters = { page, difficulty, language, visibility, search: debouncedSearch.trim() || undefined };
  const query = useQuery({ queryKey: problemKeys.list(filters), queryFn: () => listProblems(filters) });
  const remove = useMutation({ mutationFn: deleteProblem, onSuccess: () => void qc.invalidateQueries({ queryKey: ["t", "problems"] }) });
  const activeFilters = [difficulty, language, visibility, search.trim()].filter(Boolean).length;
  const totalPages = Math.ceil((query.data?.total ?? 0) / PAGE_SIZE);
  return <div className="space-y-6">
    <PageHeader eyebrow="Không gian giảng viên" title={tt.problems.title} description="Soạn nội dung, quản lý bộ kiểm thử và phát hành bài tập cho từng lớp." action={<Button asChild><Link to="/teacher/problems/new">+ {tt.problems.create}</Link></Button>} />
    <div className="grid gap-4 sm:grid-cols-3">{[["Tổng đề bài", query.data?.total ?? "—", "Trong kho đề của bạn"], ["Đang hiển thị", query.data?.items.length ?? "—", "Kết quả trên trang này"], ["Bộ lọc", activeFilters, "Tiêu chí đang áp dụng"]].map(([label, value, description]) => <Card key={label}><CardContent className="pt-6"><p className="text-xs font-semibold uppercase text-slate-500">{label}</p><p className="mt-1 text-3xl font-bold">{value}</p><p className="mt-1 text-xs text-slate-500">{description}</p></CardContent></Card>)}</div>
    <Card><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>Tìm trong kho đề</CardTitle><CardDescription className="mt-1">Thu hẹp danh sách theo thông tin bài tập.</CardDescription></div>{activeFilters > 0 && <Button variant="ghost" size="sm" onClick={() => { setDifficulty(undefined); setLanguage(undefined); setVisibility(undefined); setSearch(""); setPage(1); }}>Xóa bộ lọc</Button>}</div></CardHeader>
      <CardContent className="space-y-4"><div className="space-y-2"><label htmlFor="problem-search" className="text-sm font-semibold">Tên đề bài</label><Input id="problem-search" placeholder="Nhập tên đề cần tìm" value={search} maxLength={100} onChange={(event) => { setSearch(event.currentTarget.value); setPage(1); }} /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2"><label htmlFor="problem-difficulty" className="text-sm font-semibold">{tt.problems.fields.difficulty}</label><select id="problem-difficulty" className={selectClass} value={difficulty ?? ""} onChange={(event) => { setDifficulty((event.target.value || undefined) as ProblemFilters["difficulty"]); setPage(1); }}><option value="">{tt.problems.all}</option>{Object.entries(difficultyLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-2"><label htmlFor="problem-language" className="text-sm font-semibold">{tt.problems.fields.language}</label><select id="problem-language" className={selectClass} value={language ?? ""} onChange={(event) => { setLanguage((event.target.value || undefined) as ProblemFilters["language"]); setPage(1); }}><option value="">{tt.problems.all}</option>{Object.entries(languageLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="space-y-2"><label htmlFor="problem-visibility" className="text-sm font-semibold">{tt.problems.fields.visibility}</label><select id="problem-visibility" className={selectClass} value={visibility ?? ""} onChange={(event) => { setVisibility((event.target.value || undefined) as ProblemFilters["visibility"]); setPage(1); }}><option value="">{tt.problems.all}</option>{Object.entries(tt.problems.visibility).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      </div></CardContent>
    </Card>
    {query.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải đề bài"><LoaderCircle className="animate-spin text-blue-600" /></div>}
    <ErrorAlert error={query.error ?? remove.error} />
    {query.data?.items.length === 0 && <Card><CardContent className="py-12 text-center"><p className="font-semibold">{activeFilters ? "Không tìm thấy đề phù hợp" : tt.problems.empty}</p><p className="mt-1 text-sm text-slate-500">{activeFilters ? "Thử đổi tên hoặc xóa bộ lọc." : "Tạo đề đầu tiên để bắt đầu xây dựng kho học liệu của lớp."}</p>{!activeFilters && <Button asChild className="mt-4"><Link to="/teacher/problems/new">{tt.problems.create}</Link></Button>}</CardContent></Card>}
    {!!query.data?.items.length && <Card className="gap-0 overflow-hidden"><CardHeader className="pb-5"><CardTitle>Danh sách đề bài</CardTitle><CardDescription>Cập nhật lần lượt nội dung, testcase và phạm vi phát hành.</CardDescription></CardHeader><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm" data-testid="teacher-problem-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{[tt.problems.fields.title, tt.problems.fields.difficulty, tt.problems.fields.visibility, tt.problems.fields.language, "Thao tác"].map((heading) => <th key={heading} className="px-6 py-4">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{query.data.items.map((problem) => <tr key={problem.id}>
      <td className="px-6 py-4"><strong>{problem.title}</strong><p className="mt-1 text-xs text-slate-500">Cập nhật {new Date(problem.updated_at).toLocaleDateString("vi-VN")}</p></td>
      <td className="px-6 py-4">{problem.difficulty ? difficultyLabel[problem.difficulty] ?? problem.difficulty : "—"}</td>
      <td className="px-6 py-4"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{tt.problems.visibility[problem.visibility as keyof typeof tt.problems.visibility] ?? problem.visibility}</span></td>
      <td className="px-6 py-4">{problem.supported_languages.map((item) => languageLabel[item] ?? item).join(", ")}</td>
      <td className="px-6 py-4"><div className="flex gap-2"><Button asChild size="sm" variant="outline"><Link to={`/teacher/problems/${problem.id}`}>{tt.problems.actions.edit}</Link></Button><Button size="sm" variant="ghost" disabled={remove.isPending} onClick={() => window.confirm(tt.problems.deleteConfirm) && remove.mutate(problem.id)}>{tt.problems.actions.delete}</Button></div></td>
    </tr>)}</tbody></table></div></Card>}
    {totalPages > 1 && <nav aria-label="Phân trang đề bài" className="flex items-center gap-3"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button><span className="text-sm">Trang {page} / {totalPages}</span><Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Trang sau</Button></nav>}
  </div>;
}
