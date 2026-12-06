import { LoaderCircle } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { listAllClasses } from "./teacherApi";
import { listPublications, problemKeys, publishProblem, type Problem, unpublishProblem } from "./problemApi";

export function PublicationsPanel({ problem }: { problem: Problem }) {
  const qc = useQueryClient();
  const [classId, setClassId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const classes = useQuery({ queryKey: ["t", "classes-picker"], queryFn: listAllClasses });
  const publications = useQuery({ queryKey: problemKeys.publications(problem.id), queryFn: () => listPublications(problem.id) });
  const refresh = () => void qc.invalidateQueries({ queryKey: problemKeys.publications(problem.id) });
  const publish = useMutation({ mutationFn: () => publishProblem(problem.id, classId!), onSuccess: () => { setClassId(null); refresh(); } });
  const unpublish = useMutation({ mutationFn: (id: string) => unpublishProblem(problem.id, id), onSuccess: refresh });
  const published = new Set(publications.data?.items.map((item) => item.class_id));
  const classById = new Map(classes.data?.items.map((item) => [item.id, item]));
  const available = classes.data?.items.filter((item) => !published.has(item.id)).map((item) => ({ value: item.id, label: `${item.name} (${item.academic_year})` })) ?? [];
  const filtered = available.filter((item) => item.label.toLocaleLowerCase("vi").includes(search.trim().toLocaleLowerCase("vi")) || item.value === classId);

  return (
    <div className="space-y-6">
      <div><h3 className="text-lg font-semibold">Phát hành tới lớp</h3><p className="mt-1 text-sm text-slate-500">Chọn lớp sẽ nhìn thấy bài tập. Bạn có thể thu hồi mà không xóa nội dung đề.</p></div>
      {problem.visibility === "PRIVATE" && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{tt.problems.publications.privateHint}</div>}
      <Card className="bg-slate-50"><CardContent className="pt-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-[240px] flex-1 space-y-2">
          <label htmlFor="publication-search" className="text-sm font-semibold">Tìm lớp</label>
          <Input id="publication-search" placeholder="Nhập tên lớp hoặc năm học" value={search} onChange={(event) => setSearch(event.currentTarget.value)} disabled={problem.visibility === "PRIVATE" || available.length === 0} />
          <label htmlFor="publication-class" className="block text-sm font-semibold">{tt.problems.publications.chooseClass}</label>
          <select id="publication-class" className="h-11 w-full rounded-xl border border-input bg-white px-3 text-sm" value={classId ?? ""} onChange={(event) => setClassId(event.currentTarget.value || null)} disabled={problem.visibility === "PRIVATE" || available.length === 0}><option value="">{available.length ? tt.problems.publications.chooseClass : tt.problems.publications.noAvailable}</option>{filtered.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        </div>
        <Button onClick={() => publish.mutate()} disabled={!classId || problem.visibility === "PRIVATE" || publish.isPending}>{tt.problems.publications.publish}</Button>
      </div>
      </CardContent></Card>
      <ErrorAlert error={publish.error ?? unpublish.error ?? classes.error ?? publications.error} />
      {(classes.isPending || publications.isPending) && <div className="flex justify-center py-12" role="status" aria-label="Đang tải"><LoaderCircle className="animate-spin text-blue-600" /></div>}
      {publications.data?.items.length === 0 && <div className="py-12 text-center"><p className="font-semibold">{tt.problems.publications.empty}</p><p className="mt-1 text-sm text-slate-500">Chọn một lớp ở phía trên để bắt đầu.</p></div>}
      {!!publications.data?.items.length && (
        <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm" data-testid="publication-table">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">{tt.problems.publications.className}</th><th className="p-4">{tt.problems.publications.publishedAt}</th><th className="p-4">Trạng thái</th><th className="p-4"><span className="sr-only">Thao tác</span></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {publications.data.items.map((item) => (
              <tr key={item.id}><td className="p-4">{classById.get(item.class_id)?.name ?? item.class_id}</td><td className="p-4">{new Date(item.created_at).toLocaleString("vi-VN")}</td><td className="p-4"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Đang phát hành</span></td><td className="p-4"><Button size="sm" variant="ghost" disabled={unpublish.isPending} onClick={() => window.confirm(tt.problems.publications.unpublishConfirm) && unpublish.mutate(item.class_id)}>{tt.problems.publications.unpublish}</Button></td></tr>
            ))}
          </tbody>
        </table></div></Card>
      )}
    </div>
  );
}
