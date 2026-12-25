import { LoaderCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api, call } from "../../api/client";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { t, tt } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { PageHeader } from "../../ui/PageHeader";
import { Annotations } from "./Annotations";
import { LiveBadge } from "./LiveBadge";
import { useLive } from "./LiveProvider";
import { SignalCard } from "./SignalCard";
import { getMember, keys, listClassAssignments, listSessions, listSignals } from "./teacherApi";
import { ListPager } from "./ListPager";

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN") : "—");

export function StudentPage() {
  const { classId = "", studentId = "" } = useParams();
  const live = useLive();
  useEffect(() => live.watch(classId), [live, classId]);
  const [status, setStatus] = useState<string | null>("NEW");
  const [type, setType] = useState<string | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [signalPage, setSignalPage] = useState(1);
  const [timelinePage, setTimelinePage] = useState(1);

  const member = useQuery({ queryKey: ["t", "member", classId, studentId], queryFn: () => getMember(classId, studentId) });
  const sessions = useQuery({ queryKey: keys.sessions(classId, studentId, sessionPage), queryFn: () => listSessions(classId, studentId, sessionPage) });
  const timeline = useQuery({ queryKey: ["t", "student-timeline", classId, studentId, timelinePage], queryFn: () => call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/timeline", { params: { path: { class_id: classId, student_id: studentId }, query: { page: timelinePage, size: 20 } } })) });
  const points = useQuery({ queryKey: ["t", "student-points", classId, studentId], queryFn: () => call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/points", { params: { path: { class_id: classId, student_id: studentId } } })) });
  const classStats = useQuery({ queryKey: ["statistics", "class", classId], queryFn: () => call(api.GET("/api/v1/classes/{class_id}/statistics", { params: { path: { class_id: classId } } })) });
  const classAssignments = useQuery({ queryKey: ["t", "class-assignments", classId], queryFn: () => listClassAssignments(classId) });
  const summary = classStats.data?.students.find((item) => item.student_id === studentId);
  const assignmentCount = classAssignments.data?.items.length ?? 0;
  const passedAll = classAssignments.data?.items.reduce((sum, assignment) => sum + assignment.students.filter((item) => item.student_id === studentId && item.state === "SUBMITTED" && item.total_tests > 0 && item.passed_tests === item.total_tests).length, 0) ?? 0;
  const fullscreenExits = classAssignments.data?.items.reduce((sum, assignment) => sum + (assignment.students.find((item) => item.student_id === studentId)?.fullscreen_exit_count ?? 0), 0) ?? 0;
  const signals = useQuery({
    queryKey: [...keys.signals(classId, studentId, signalPage), status, type],
    queryFn: () => listSignals(classId, studentId, { status: status ?? undefined, signal_type: type ?? undefined }, signalPage),
  });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Hồ sơ học tập" title={member.data?.full_name ?? studentId} description={`${member.data?.username ? `@${member.data.username} · ` : ""}Các phiên làm bài, tiến độ và tín hiệu hỗ trợ.`} action={<LiveBadge />} />
      <ErrorAlert error={member.error} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <SummaryMetric label="Điểm trung bình lớp" value={summary?.score == null ? "Chưa có dữ liệu" : `${summary.score.toFixed(1)}%`} />
        <SummaryMetric label="Bài đã nộp" value={`${summary?.submission_count ?? (classStats.isPending ? "…" : 0)}/${assignmentCount || "—"}`} />
        <SummaryMetric label="Đạt tất cả test" value={`${passedAll}/${assignmentCount || "—"}`} />
        <SummaryMetric label="Lần chạy thử" value={summary?.run_count ?? (classStats.isPending ? "…" : 0)} />
        <SummaryMetric label="Lần rời toàn màn hình" value={fullscreenExits} />
      </div>
      <ErrorAlert error={classStats.error ?? classAssignments.error} />
      <Card><CardContent className="pt-6"><div className="flex flex-wrap justify-between gap-3"><div><p className="text-sm text-slate-500">Điểm luyện tập tích lũy</p><p className="text-3xl font-bold">{points.data?.total ?? (points.isPending ? "…" : "—")}</p></div><p className="text-sm text-slate-500">{points.data?.transactions.length ?? 0} lần ghi nhận</p></div><ErrorAlert error={points.error} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Dòng thời gian học sinh</CardTitle><p className="text-sm text-slate-500">Sự kiện từ các phiên được phép xem trong lớp, mới nhất trước.</p></CardHeader><CardContent className="space-y-3"><ErrorAlert error={timeline.error} />{timeline.isPending && <p role="status">Đang tải dòng thời gian…</p>}{timeline.data?.items.length === 0 && <p className="text-slate-500">Chưa có sự kiện.</p>}{timeline.data?.items.map((event, index) => <div key={`${event.session_id}-${event.server_timestamp}-${index}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2"><div><p className="font-semibold">{tt.eventType[event.event_type] ?? event.event_type} · {event.problem_title}{event.verdict ? ` · ${t.verdicts[event.verdict] ?? event.verdict}` : ""}</p><p className="text-sm text-slate-500">{fmt(event.server_timestamp)}</p></div><Button asChild size="sm" variant="outline"><Link to={`/teacher/classes/${classId}/students/${studentId}/sessions/${event.session_id}`}>Xem phiên</Link></Button></div>)}{timeline.data && <ListPager total={timeline.data.total} page={timelinePage} onChange={setTimelinePage} />}</CardContent></Card>
      <div className="grid items-start gap-6 lg:grid-cols-[7fr_5fr]">
        <Card><CardHeader><CardTitle>{tt.student.sessions}</CardTitle></CardHeader><CardContent>
          {sessions.isPending && <div className="flex justify-center py-12" role="status" aria-label="Đang tải phiên"><LoaderCircle className="animate-spin text-blue-600" /></div>}
          <ErrorAlert error={sessions.error} />
          {sessions.data && sessions.data.items.length === 0 && <p className="text-slate-500">{tt.student.noSessions}</p>}
          {sessions.data && sessions.data.items.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm" data-testid="session-table"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{[tt.student.problem, tt.student.opened, tt.student.status, tt.student.verdict, tt.student.signalCount, "Thao tác"].map((heading) => <th className="p-3" key={heading}>{heading}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
                {sessions.data.items.map((s) => (
                  <tr key={s.id}>
                    <td className="p-3">
                      {s.problem_title}
                      <p className="text-xs text-slate-500">
                        {tt.context[s.context] ?? s.context}
                        {s.exam_title ? ` · ${s.exam_title}` : ""}
                      </p>
                    </td>
                    <td className="p-3">{fmt(s.opened_at)}</td>
                    <td className="p-3">
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                        {tt.sessionStatus[s.status] ?? s.status}
                      </span>
                    </td>
                    <td className="p-3">{s.latest_submission_verdict ? (t.verdicts[s.latest_submission_verdict] ?? s.latest_submission_verdict) : "—"}</td>
                    <td className="p-3">{s.signal_count}</td>
                    <td className="p-3">
                      <Button asChild size="sm"><Link to={`/teacher/classes/${classId}/students/${studentId}/sessions/${s.id}`}>
                        {tt.klass.view}
                      </Link></Button>
                    </td>
                  </tr>
                ))}
              </tbody></table></div>
          )}
          {sessions.data && <ListPager total={sessions.data.total} page={sessionPage} onChange={setSessionPage} />}
          </CardContent></Card>
        <Card><CardHeader><CardTitle>{tt.student.signals}</CardTitle><p className="text-sm text-slate-500">Tín hiệu giúp ưu tiên quan sát, không thay thế đánh giá của giảng viên.</p></CardHeader><CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2"><label htmlFor="signal-status" className="text-sm font-semibold">{tt.student.filterStatus}</label><select id="signal-status" className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm" value={status ?? ""} onChange={(event) => { setStatus(event.currentTarget.value || null); setSignalPage(1); }}><option value="">Tất cả</option>{Object.entries(tt.signalStatus).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
              <div className="space-y-2"><label htmlFor="signal-type" className="text-sm font-semibold">{tt.student.filterType}</label><select id="signal-type" className="h-10 w-full rounded-lg border border-input bg-white px-3 text-sm" value={type ?? ""} onChange={(event) => { setType(event.currentTarget.value || null); setSignalPage(1); }}><option value="">Tất cả</option>{Object.entries(tt.signalType).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
            </div>
            <ErrorAlert error={signals.error} />
            {signals.data && signals.data.items.length === 0 && <p className="text-slate-500">{tt.student.noSignals}</p>}
            {signals.data?.items.map((s) => <SignalCard key={s.id} classId={classId} signal={s} />)}
            {signals.data && <ListPager total={signals.data.total} page={signalPage} onChange={setSignalPage} />}
            <Annotations studentId={studentId} />
          </CardContent></Card>
      </div>
    </div>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string | number }) {
  return <Card><CardContent className="pt-5"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></CardContent></Card>;
}
