import { Button } from "../../components/ui/button";
import { teacherPageSize } from "./teacherApi";

export function ListPager({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  if (total <= teacherPageSize) return null;
  const pages = Math.ceil(total / teacherPageSize);
  return <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-3 p-4"><span className="text-sm text-slate-500">Tổng cộng {total} mục</span><div className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Trang trước</Button><span className="text-sm text-slate-600">{page} / {pages}</span><Button type="button" variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Trang sau</Button></div></nav>;
}
