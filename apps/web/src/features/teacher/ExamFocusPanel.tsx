import { useQuery } from "@tanstack/react-query";
import { rawJson, refreshAccessToken } from "../../api/auth";
import { ApiError } from "../../api/errors";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { focusLabels } from "../studentExam/ExamFocusGuard";
type Log = { items: { student_id: string; full_name: string; events: { id: string; kind: string; occurred_at: string; received_at: string; duration_ms: number }[] }[] };
export function ExamFocusPanel({examId}: {examId: string}) {
  const q = useQuery({
    queryKey: ["exam-focus", examId], refetchInterval: 5000,
    queryFn: async () => {
      const read = () => rawJson<Log>("/api/v1/exams/" + examId + "/focus-events", {auth:true});
      try { return await read(); } catch(error) {
        if (error instanceof ApiError && error.status === 401 && await refreshAccessToken()) return read();
        throw error;
      }
    },
  });
  return <section className="space-y-3 rounded-xl border bg-white p-5" aria-label="Dấu vết cửa sổ thi">
    <h3 className="font-semibold">Dấu vết cửa sổ thi</h3>
    <p className="text-sm text-slate-500">Giờ sự kiện do thiết bị ghi nhận, giờ nhận do máy chủ ghi nhận. Chuyển cửa sổ hoặc thông báo hệ thống có thể tạo dấu vết; cần xem xét bối cảnh.</p>
    <ErrorAlert error={q.error}/>
    {q.isPending && <p role="status">Đang tải dấu vết…</p>}
    {q.data?.items.length === 0 && <p>Chưa có sinh viên tham gia.</p>}
    {q.data?.items.map(student => <details key={student.student_id} className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">{student.full_name} · {student.events.filter(event => event.kind === "WINDOW_LEFT").length} lần rời cửa sổ · {student.events.filter(event => event.kind === "FULLSCREEN_EXIT").length} lần thoát toàn màn hình</summary>
      <div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>Thời điểm thiết bị</th><th>Sự kiện</th><th>Thời gian vắng</th><th>Máy chủ nhận</th></tr></thead><tbody>
        {[...student.events].reverse().map(event => <tr key={event.id}><td className="p-2">{new Date(event.occurred_at).toLocaleString("vi-VN")}</td><td>{focusLabels[event.kind] ?? event.kind}</td><td>{event.kind === "WINDOW_RETURNED" ? (event.duration_ms / 1000).toFixed(1) + " giây" : "—"}</td><td>{new Date(event.received_at).toLocaleString("vi-VN")}</td></tr>)}
      </tbody></table>{!student.events.length && <p>Chưa có dấu vết.</p>}</div>
    </details>)}
  </section>;
}
