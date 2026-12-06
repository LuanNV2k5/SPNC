import { LoaderCircle } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, call } from "../../api/client";
import { tt, ts } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";

/** Student: joined classes and join-by-invite-code (docs/47 §3.5). */
export function MyClassesPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const classes = useQuery({ queryKey: ["my-classes", page], queryFn: () => call(api.GET("/api/v1/my/classes", { params: { query: { page, size: 20 } } })) });
  const [code, setCode] = useState("");
  const join = useMutation({
    mutationFn: () => call(api.POST("/api/v1/my/classes/join", { body: { invite_code: code.trim() } })),
    onSuccess: () => {
      setCode("");
      void qc.invalidateQueries({ queryKey: ["my-classes"] });
      void qc.invalidateQueries({ queryKey: ["practice-problems"] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    join.mutate();
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Không gian sinh viên" title={ts.title} description="Tham gia lớp bằng mã mời do giảng viên cung cấp." />
      <Card>
        <CardHeader><CardTitle>Tham gia lớp mới</CardTitle><CardDescription>Mã không phân biệt chữ hoa và chữ thường.</CardDescription></CardHeader>
        <CardContent><form onSubmit={submit}>
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-[220px] flex-1 space-y-2"><label className="text-sm font-semibold" htmlFor="invite-code">{ts.code}</label><Input id="invite-code" placeholder="Ví dụ: ABCD1234" value={code} onChange={(e) => setCode(e.currentTarget.value)} required maxLength={16} name="invite_code" /></div>
            <Button type="submit" disabled={join.isPending}>
              {ts.join}
            </Button>
          </div>
        </form>
        {join.isSuccess && (
          <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800" data-testid="join-ok">
            {ts.joined}
          </div>
        )}
        <ErrorAlert error={join.error} />
      </CardContent></Card>
      {classes.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải lớp học"><LoaderCircle className="animate-spin text-blue-600" /></div>}
      <ErrorAlert error={classes.error} />
      {classes.data && classes.data.items.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-12 text-center"><p className="font-semibold">{ts.empty}</p><p className="mt-1 text-sm text-slate-500">Nhập mã mời phía trên để lớp xuất hiện tại đây.</p></div>}
      {classes.data && classes.data.items.length > 0 && (
        <Card className="gap-0 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[400px] text-left text-sm" data-testid="my-class-table">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-4">{tt.classes.name}</th><th className="px-6 py-4">{tt.classes.year}</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {classes.data.items.map((c) => (
              <tr key={c.id}><td className="px-6 py-4"><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-full bg-blue-50 font-bold text-blue-700">{c.name.charAt(0).toUpperCase()}</span><span className="font-semibold">{c.name}</span></div></td><td className="px-6 py-4"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{c.academic_year}</span></td></tr>
            ))}
          </tbody>
        </table></div></Card>
      )}
      {classes.data && classes.data.total > 20 && <nav aria-label="Phân trang lớp học" className="flex items-center gap-3"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button><span className="text-sm">Trang {page} / {Math.ceil(classes.data.total / 20)}</span><Button variant="outline" size="sm" disabled={page >= Math.ceil(classes.data.total / 20)} onClick={() => setPage(page + 1)}>Trang sau</Button></nav>}
    </div>
  );
}
