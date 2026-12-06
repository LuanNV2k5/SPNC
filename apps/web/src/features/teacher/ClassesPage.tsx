import { LoaderCircle } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { createClass, keys, listClasses } from "./teacherApi";
import { ListPager } from "./ListPager";

export function ClassesPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [created, setCreated] = useState(false);
  const classes = useQuery({ queryKey: keys.classes(page), queryFn: () => listClasses(page) });
  const [name, setName] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const create = useMutation({
    mutationFn: () => createClass(name, year),
    onSuccess: () => {
      setName("");
      setPage(1);
      setCreated(true);
      void qc.invalidateQueries({ queryKey: keys.classes() });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Không gian giảng viên" title={tt.classes.title} description="Tạo lớp, chia sẻ mã tham gia và theo dõi hoạt động học tập." />
      <Card>
        <CardHeader><CardTitle>Tạo lớp học mới</CardTitle><CardDescription>Mã tham gia sẽ được tạo tự động sau khi lưu.</CardDescription></CardHeader>
        <CardContent><form onSubmit={submit}>
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-[220px] flex-1 space-y-2"><label htmlFor="class-name" className="text-sm font-semibold">{tt.classes.name}</label><Input id="class-name" value={name} onChange={(e) => setName(e.currentTarget.value)} required name="class_name" /></div>
            <div className="w-36 space-y-2"><label htmlFor="academic-year" className="text-sm font-semibold">{tt.classes.year}</label><Input id="academic-year" value={year} onChange={(e) => setYear(e.currentTarget.value)} required name="academic_year" /></div>
            <Button type="submit" disabled={create.isPending}>
              {tt.classes.create}
            </Button>
          </div>
        </form>
        <ErrorAlert error={create.error} />
        {created && <div role="status" className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">Đã tạo lớp học.<button type="button" aria-label="Đóng thông báo" onClick={() => setCreated(false)}>✕</button></div>}
      </CardContent></Card>
      {classes.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải lớp học"><LoaderCircle className="animate-spin text-blue-600" /></div>}
      <ErrorAlert error={classes.error} />
      {classes.data && classes.data.items.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center"><p className="font-semibold">{tt.classes.empty}</p><p className="mt-1 text-sm text-slate-500">Lớp mới sẽ xuất hiện tại đây cùng mã mời.</p></div>}
      {classes.data && classes.data.items.length > 0 && (
        <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm" data-testid="class-table">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-4">{tt.classes.name}</th><th className="px-6 py-4">{tt.classes.year}</th><th className="px-6 py-4">{tt.classes.inviteCode}</th><th className="px-6 py-4"><span className="sr-only">Thao tác</span></th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {classes.data.items.map((c) => (
              <tr key={c.id}>
                <td className="px-6 py-4"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-blue-50 font-bold text-blue-700">{c.name.charAt(0).toUpperCase()}</span><span className="font-semibold">{c.name}</span></div></td>
                <td className="px-6 py-4">{c.academic_year}</td>
                <td className="px-6 py-4"><code className="rounded-lg bg-slate-100 px-2 py-1">{c.invite_code}</code></td>
                <td className="px-6 py-4">
                  <Button asChild size="sm" variant="outline"><Link to={`/teacher/classes/${c.id}`}>
                    {tt.classes.open}
                  </Link></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div><ListPager total={classes.data.total} page={page} onChange={setPage} /></Card>
      )}
    </div>
  );
}
