import { LoaderCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api, call } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";

const verdicts: Record<string, string> = { ACCEPTED: "Đúng", WRONG_ANSWER: "Sai kết quả", COMPILE_ERROR: "Lỗi biên dịch", RUNTIME_ERROR: "Lỗi khi chạy", TIME_LIMIT_EXCEEDED: "Quá thời gian", MEMORY_LIMIT_EXCEEDED: "Quá bộ nhớ", OUTPUT_LIMIT_EXCEEDED: "Đầu ra quá lớn", INTERNAL_ERROR: "Lỗi hệ thống" };
const label = (value: unknown) => typeof value === "string" ? verdicts[value] ?? value : "—";
type CaseView = { order_index?: number; is_sample?: boolean; verdict?: string; passed?: boolean; execution_time_ms?: number; memory_used_kb?: number; input?: string; expected_output?: string; stdout?: string; stderr?: string };

export function visibleCases(result: unknown): CaseView[] {
  if (!result || typeof result !== "object" || !("testcases" in result) || !Array.isArray(result.testcases)) return [];
  return result.testcases.map((raw: unknown) => {
    if (!raw || typeof raw !== "object") return {};
    const item = raw as Record<string, unknown>;
    const safe: CaseView = {
      order_index: typeof item.order_index === "number" ? item.order_index : undefined,
      is_sample: item.is_sample === true,
      verdict: typeof item.verdict === "string" ? item.verdict : undefined,
      passed: item.passed === true,
      execution_time_ms: typeof item.execution_time_ms === "number" ? item.execution_time_ms : undefined,
      memory_used_kb: typeof item.memory_used_kb === "number" ? item.memory_used_kb : undefined,
    };
    if (safe.is_sample) for (const key of ["input", "expected_output", "stdout", "stderr"] as const) if (typeof item[key] === "string") safe[key] = item[key] as string;
    return safe;
  });
}

export function SubmissionDetailPage() {
  const { submissionId = "" } = useParams();
  const q = useQuery({ queryKey: ["student-progress", "submission", submissionId], queryFn: () => call(api.GET("/api/v1/my/submissions/{submission_id}", { params: { path: { submission_id: submissionId } } })) });
  const item = q.data;
  const result = item?.result_visible && item.judge_result && typeof item.judge_result === "object" ? item.judge_result as Record<string, unknown> : null;
  const cases = visibleCases(result);
  return <div className="space-y-6"><PageHeader eyebrow="Không gian học sinh" title="Chi tiết bài nộp" description="Kết quả chấm của bài bạn đã nộp." action={<Button asChild variant="outline"><Link to="/student/progress">Lịch sử bài nộp</Link></Button>} />
    {q.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải bài nộp"><LoaderCircle className="animate-spin text-blue-600" /></div>}<ErrorAlert error={q.error} />
    {item && <><Card><CardContent className="space-y-3 pt-6">
      <p>Thời điểm: {new Date(item.created_at).toLocaleString("vi-VN")}</p><p>Trạng thái: {item.status === "COMPLETED" ? "Đã chấm" : item.status === "FAILED_INTERNAL" ? "Lỗi xử lý" : "Đang chấm"}</p><p>Nguồn: {item.exam_id ? "Bài thi" : "Luyện tập"}</p>
      <Button asChild variant="outline"><Link to={item.exam_id ? `/student/exams/${item.exam_id}/problems/${item.problem_id}` : `/practice/problems/${item.problem_id}`}>Mở đề bài</Link></Button>
      {item.result_visible ? <div className="flex items-center gap-3"><span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{label(item.verdict)}</span><span>Điểm: {item.score ?? "—"}</span></div> : <p className="text-slate-500">Kết quả đang ẩn theo cấu hình kỳ thi.</p>}
    </CardContent></Card>
    {item.result_visible && <Card><CardHeader><CardTitle>Kết quả từng bộ kiểm thử</CardTitle></CardHeader><CardContent className="space-y-4">
      {result && typeof result.passed_count === "number" && typeof result.total_count === "number" && <p>Đạt {result.passed_count}/{result.total_count} bộ kiểm thử.</p>}
      {result && typeof result.compile_error_message === "string" && <pre className="overflow-auto rounded-xl bg-slate-100 p-4 text-sm whitespace-pre-wrap">{result.compile_error_message}</pre>}
      {cases.length === 0 && <p className="text-slate-500">Chưa có chi tiết bộ kiểm thử.</p>}
      {cases.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-50 text-slate-500"><tr>{["Bộ kiểm thử", "Kết quả", "Thời gian", "Bộ nhớ"].map((heading) => <th key={heading} className="px-4 py-3">{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{cases.map((test, index) => <tr key={index}><td className="px-4 py-3">{test.is_sample ? "Mẫu" : "Ẩn"} #{test.order_index ?? index + 1}</td><td className="px-4 py-3">{label(test.verdict)}</td><td className="px-4 py-3">{test.execution_time_ms ?? "—"} ms</td><td className="px-4 py-3">{test.memory_used_kb ?? "—"} KB</td></tr>)}</tbody></table></div>}
      {cases.filter((test) => test.is_sample).map((test, index) => <div key={index} className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">Bộ kiểm thử mẫu #{test.order_index ?? index + 1}</h3>{([["Đầu vào", test.input], ["Đầu ra mong đợi", test.expected_output], ["Đầu ra thực tế", test.stdout], ["Thông báo lỗi", test.stderr]] as const).map(([title, value]) => value !== undefined && <div key={title} className="mt-3 space-y-1"><p className="text-sm">{title}</p><pre className="overflow-auto rounded-lg bg-slate-100 p-3 text-sm whitespace-pre-wrap">{value}</pre></div>)}</div>)}
    </CardContent></Card>}
    </>}
  </div>;
}
