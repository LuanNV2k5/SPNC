import { useState } from "react";
import { Button } from "../../components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ApiError } from "../../api/errors";
import { rawJson, refreshAccessToken } from "../../api/auth";
import { ErrorAlert } from "../../ui/ErrorAlert";

type State = "OPEN" | "EXPIRED" | "UPCOMING" | "CLOSED" | "BLOCKED";
type ClassTasksResponse = {
  as_of: string;
  classes: {
    class_id: string;
    class_name: string;
    counts: Record<State, number>;
    items: { id: string; title: string; kind: "EXAM" | "PRACTICE"; state: State; count: number; deadline: string | null; href: string }[];
  }[];
};
const labels: Record<State, string> = {
  OPEN: "Còn được nộp", EXPIRED: "Đã hết hạn", UPCOMING: "Chưa mở",
  CLOSED: "Đã kết thúc lượt thi", BLOCKED: "Tạm khóa khi đang thi",
};

export function ClassTasks() {
  const [filter, setFilter] = useState<State | "ALL">("OPEN");
  const query = useQuery({
    queryKey: ["student-class-tasks"],
    queryFn: async () => {
      try {
        return await rawJson<ClassTasksResponse>("/api/v1/my/tasks", { auth: true });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401 && await refreshAccessToken()) {
          return rawJson<ClassTasksResponse>("/api/v1/my/tasks", { auth: true });
        }
        throw error;
      }
    },
    refetchInterval: 15000,
  });
  return <section aria-label="Bài chưa nộp theo lớp" className="space-y-4">
    <div className="student-task-filters" role="group" aria-label="Lọc trạng thái công việc">
      <Button size="sm" variant={filter === "ALL" ? "default" : "outline"} aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")}>Tất cả</Button>
      {(Object.keys(labels) as State[]).map(state => <Button key={state} size="sm" variant={filter === state ? "default" : "outline"} aria-pressed={filter === state} onClick={() => setFilter(state)}>{labels[state]} ({query.data?.classes.reduce((sum, group) => sum + group.counts[state], 0) ?? 0})</Button>)}
    </div>
    <p className="text-sm text-slate-500">Bài chưa nộp được nhóm theo lớp. Chọn trạng thái để xem việc cần làm.</p>
    {query.isPending && <p role="status">Đang tải thống kê lớp…</p>}
    <ErrorAlert error={query.error} />
    {query.data?.classes.length === 0 && <p>Bạn chưa tham gia lớp đang hoạt động. <Link className="text-blue-700" to="/classes">Tham gia lớp</Link></p>}
    <div className="student-task-grid">{query.data?.classes.map((group) => <article key={group.class_id} className="student-task-class space-y-3 rounded-xl border p-4">
      <h4 className="font-semibold">{group.class_name}</h4>
      <div className="flex flex-wrap gap-2 text-sm">{(Object.keys(labels) as State[]).filter(state => group.counts[state] > 0).map((state) =>
        <span key={state} className={state === "EXPIRED" ? "rounded-lg bg-amber-50 px-2 py-1 text-amber-900" : "rounded-lg bg-slate-100 px-2 py-1"}>{labels[state]}: {group.counts[state]}</span>)}</div>
      {group.items.length === 0 && <p className="text-sm">Không có bài chưa nộp trong các bài đã giao.</p>}
      {group.items.length > 0 && filter !== "ALL" && !group.items.some(item => item.state === filter) && <p className="text-sm text-slate-500">Không có bài ở trạng thái này.</p>}
      {group.items.filter(item => filter === "ALL" || item.state === filter).map((item) => <div key={item.kind + item.id} className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
        <div><p className="font-medium">{item.title}</p><p className="text-sm text-slate-500">{item.kind === "EXAM" ? item.count + " bài chưa nộp trong kỳ thi" : "Bài luyện tập"} · {labels[item.state]} · {item.deadline ? "Hạn " + new Date(item.deadline).toLocaleString("vi-VN") : "Không có hạn nộp"}</p></div>
        <Link className="text-sm font-medium text-blue-700" to={item.href}>{item.state === "OPEN" ? item.kind === "EXAM" ? "Vào kỳ thi" : "Làm bài" : "Xem chi tiết"}</Link>
      </div>)}
    </article>)}</div>
  </section>;
}

