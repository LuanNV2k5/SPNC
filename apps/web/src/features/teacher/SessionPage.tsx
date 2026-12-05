import { LoaderCircle } from "lucide-react";
import { DiffEditor, Editor } from "@monaco-editor/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { t, tt } from "../../i18n/vi";
import { Replay, type ReplayEvent, type SnapshotPoint, type Verification } from "../../trace";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { Annotations } from "./Annotations";
import { LiveBadge } from "./LiveBadge";
import { useLive } from "./LiveProvider";
import { SignalCard } from "./SignalCard";
import { getSnapshot, keys, loadTimeline, type Signal } from "./teacherApi";

const MONACO_LANGUAGE: Record<string, string> = { CPP17: "cpp", PYTHON3: "python" };
const ACTIVE_REFRESH_MS = 15_000; // keystrokes never travel over the socket (docs/47 F5)
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("vi-VN") : "—");
const fmtTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("vi-VN") : "");
const firstRunUnavailable: Record<string, string> = {
  NO_CLICK: "Chưa ghi nhận bấm chạy",
  MISSING_CLICK: "Thiếu thời điểm bấm chạy trong log",
  MISSING_OPEN: "Thiếu thời điểm mở đề trong log",
  CLOCK_MISSING: "Thiếu thông tin đồng hồ của thiết bị",
  CLOCK_MISMATCH: "Hai mốc đến từ các phiên đồng hồ khác nhau",
  CLOCK_REVERSED: "Thời gian thiết bị không nhất quán",
};

// Snapshots are immutable (REQ-TRACE-014): fetch each one once per page load
const snapshotCache = new Map<string, Promise<{ source_code?: string | null; content_available: boolean }>>();
const cachedSnapshot = (c: string, st: string, se: string, id: string) => {
  if (!snapshotCache.has(id)) snapshotCache.set(id, getSnapshot(c, st, se, id).catch((e) => (snapshotCache.delete(id), Promise.reject(e))));
  return snapshotCache.get(id)!;
};

type StoredEvent = ReplayEvent & { id: string; server_timestamp: string };

function describe(e: ReplayEvent): string {
  const p = e.payload;
  const label = tt.eventType[e.event_type] ?? e.event_type;
  switch (e.event_type) {
    case "EDITOR_CHANGED": {
      const text = typeof p.text === "string" ? p.text : "";
      const shown = text.length > 24 ? `${text.slice(0, 24)}…` : text;
      return `${label} · ${String(p.operation_type)} ${JSON.stringify(shown)}${p.input_source === "paste" ? " · dán" : ""}`;
    }
    case "RUN_REQUESTED":
      return `${label}${p.input_used ? ` · input ${JSON.stringify(String(p.input_used).slice(0, 16))}` : ""}`;
    case "RUN_COMPLETED":
      return `${label} · ${p.verdict ? (t.verdicts[String(p.verdict)] ?? String(p.verdict)) : String(p.status)}`;
    case "STUDENT_IO_DESCRIPTION_SAVED":
      return label;
    default:
      return label;
  }
}

/** Sequence closest to an instant (signal evidence → timeline point). */
function sequenceAt(events: StoredEvent[], iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const at = new Date(iso).getTime();
  let best: number | null = null;
  for (const e of events) {
    if (new Date(e.server_timestamp).getTime() <= at) best = e.sequence_number;
    else break;
  }
  return best ?? events[0]?.sequence_number ?? null;
}

function signalSequence(events: StoredEvent[], s: Signal): number | null {
  const ev = s.evidence as Record<string, unknown>;
  for (const idKey of ["first_code_event_id", "meaningful_event_before_id"]) {
    const hit = events.find((e) => e.id === ev[idKey]);
    if (hit) return hit.sequence_number;
  }
  const runId = Array.isArray(ev.run_ids) ? ev.run_ids[ev.run_ids.length - 1] : undefined;
  const run = events.find((e) => e.event_type === "RUN_REQUESTED" && e.payload.run_id === runId);
  if (run) return run.sequence_number;
  return sequenceAt(events, ev.first_code_event_time ?? ev.start_time ?? ev.time_range_end ?? s.detected_at);
}

export function SessionPage() {
  const { classId = "", studentId = "", sessionId = "" } = useParams();
  const live = useLive();
  useEffect(() => live.watch(classId), [live, classId]);
  const [progress, setProgress] = useState<[number, number] | null>(null);

  const q = useQuery({
    queryKey: keys.timeline(sessionId),
    queryFn: () => loadTimeline(classId, studentId, sessionId, (a, b) => setProgress([a, b])),
    refetchInterval: (query) => (query.state.data?.timeline.session.status === "ACTIVE" ? ACTIVE_REFRESH_MS : false),
  });
  const timeline = q.data?.timeline;
  const events = (q.data?.events ?? []) as StoredEvent[];
  const replay = useMemo(
    () => (q.data ? new Replay(q.data.events, { highestContiguous: q.data.timeline.state.highest_contiguous_sequence }) : null),
    [q.data],
  );

  // Verify the replay against every snapshot, in sequence order (docs/47 §3.3 step 4)
  const [checks, setChecks] = useState<Record<string, Verification>>({});
  const [contents, setContents] = useState<Record<string, string>>({});
  const [checkError, setCheckError] = useState<unknown>(null);
  useEffect(() => {
    if (!replay) return;
    let cancelled = false;
    setChecks({});
    (async () => {
      for (const point of replay.snapshotPoints()) {
        const snap = await cachedSnapshot(classId, studentId, sessionId, point.snapshotId);
        if (cancelled) return;
        if (!snap.content_available || snap.source_code == null) continue;
        const v = replay.verify(point, snap.source_code);
        setContents((c) => ({ ...c, [point.snapshotId]: snap.source_code! }));
        setChecks((c) => ({ ...c, [point.snapshotId]: v }));
      }
    })().catch((e) => !cancelled && setCheckError(e));
    return () => {
      cancelled = true;
    };
  }, [replay, classId, studentId, sessionId]);

  const last = replay?.lastSequence ?? 0;
  const [pos, setPos] = useState<number | null>(null);
  const at = Math.min(pos ?? last, last);
  const [compare, setCompare] = useState(false);
  const points = replay?.snapshotPoints() ?? [];
  const pointHere: SnapshotPoint | undefined = points.find((p) => p.sequence === at);
  const code = useMemo(() => replay?.codeAt(at) ?? "", [replay, at, checks]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.isPending) {
    return (
      <div className="flex items-center gap-3" role="status"><LoaderCircle className="animate-spin text-blue-600" />{progress && <span className="text-sm">{tt.session.loading(progress[0], progress[1])}</span>}</div>
    );
  }
  if (!timeline || !replay) return <ErrorAlert error={q.error} />;
  const s = timeline.session;
  const nearby = events.slice(Math.max(0, at - 40), at + 40);
  const verified = Object.values(checks);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-600">Phát lại phiên làm bài</p>
          <h2 className="mt-1 text-2xl font-bold">{s.problem_title}</h2>
          <p className="text-sm text-slate-500">
            {tt.context[s.context] ?? s.context} · {tt.student.opened} {fmt(s.opened_at)} · {tt.session.firstCode} {fmt(s.first_code_at)} · {tt.student.ended}{" "}
            {fmt(s.ended_at)}
            {s.working_time_seconds != null ? ` · ${tt.session.workingTime} ${Math.round(s.working_time_seconds / 60)} phút` : ""}
            {s.final_loc != null ? ` · ${tt.session.finalLoc} ${s.final_loc}` : ""}
          </p>
          <p className="mt-2 text-sm text-slate-600">Chạy thử đầu tiên: {s.first_run_delay_seconds == null ? firstRunUnavailable[s.first_run_delay_reason ?? ""] ?? "Chưa có dữ liệu đo tin cậy" : `${Math.round(s.first_run_delay_seconds)} giây sau khi mở đề`} · Lỗi chạy liên tiếp: {s.consecutive_run_failures == null ? "Chưa xác định" : s.consecutive_run_failures}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            {tt.sessionStatus[s.status] ?? s.status}
          </span>
          <LiveBadge />
          <Button asChild variant="ghost" size="sm"><Link to={`/teacher/classes/${classId}/students/${studentId}`}>
            {tt.session.back}
          </Link></Button>
        </div>
      </div>
      {s.trace_purged_at && <div role="status" className="rounded-xl bg-slate-100 p-4">{tt.session.purged}</div>}
      {replay.gapAfter !== null && <div role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">{tt.session.gap(replay.gapAfter)}</div>}
      <ErrorAlert error={checkError} />

      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
          <Card><CardContent className="space-y-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm" data-testid="replay-position" data-sequence={at}>
                {tt.session.position(at, last)}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {verified.length > 0 && (
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700" data-testid="replay-verification" data-checked={verified.length} data-mismatch={verified.filter((v) => v.status === "mismatch").length}>
                    {verified.filter((v) => v.status === "match").length}/{verified.length} {tt.session.match}
                  </span>
                )}
                {pointHere && contents[pointHere.snapshotId] !== undefined && (
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.currentTarget.checked)} />{tt.session.snapshot} ↔ {tt.session.replayed}</label>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" aria-label="Về đầu" onClick={() => setPos(0)}>
                ⏮
              </Button>
              <Button size="sm" variant="outline" aria-label="Sự kiện trước" onClick={() => setPos(Math.max(0, at - 1))}>
                ◀
              </Button>
              <Button size="sm" variant="outline" aria-label="Sự kiện tiếp theo" onClick={() => setPos(Math.min(last, at + 1))}>
                ▶
              </Button>
              <Button size="sm" variant="outline" aria-label="Về cuối" onClick={() => setPos(null)}>
                ⏭
              </Button>
              <input className="min-w-32 flex-1 accent-blue-600" type="range" aria-label="Vị trí phát lại" min={0} max={Math.max(1, last)} value={at} onChange={(e) => setPos(Number(e.currentTarget.value))} />
            </div>
            {pointHere && checks[pointHere.snapshotId] && (
              <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700" data-testid="point-verification" data-status={checks[pointHere.snapshotId]!.status}>
                {checks[pointHere.snapshotId]!.status === "match" ? `✓ ${tt.session.match}` : tt.session.mismatch}
              </span>
            )}
            <div className="overflow-hidden rounded-xl border border-slate-200">
              {compare && pointHere && contents[pointHere.snapshotId] !== undefined ? (
                <DiffEditor height="380px" language={MONACO_LANGUAGE[timelineLanguage(events)] ?? "plaintext"} original={contents[pointHere.snapshotId]} modified={code} options={{ readOnly: true, minimap: { enabled: false } }} />
              ) : (
                <Editor height="380px" language={MONACO_LANGUAGE[timelineLanguage(events)] ?? "plaintext"} value={code} options={{ readOnly: true, minimap: { enabled: false }, scrollBeyondLastLine: false }} />
              )}
            </div>
            <div className="flex justify-between"><h3 className="font-semibold">{tt.session.events}</h3><span className="text-sm text-slate-500">{events.length} sự kiện</span></div>
            <div className="h-[260px] overflow-auto">
              <table className="w-full text-left text-sm" data-testid="event-list"><tbody>
                  {nearby.length === 0 && (
                    <tr><td>{tt.session.noEvents}</td></tr>
                  )}
                  {nearby.map((e) => (
                    <tr key={e.sequence_number} className={e.sequence_number === at ? "bg-blue-50" : ""}><td className="w-16 p-2"><button className="text-blue-700" onClick={() => setPos(e.sequence_number)}>#{e.sequence_number}</button></td><td className="w-24 p-2">{fmtTime(e.server_timestamp)}</td><td className="p-2">{e.event_type === "STUDENT_IO_DESCRIPTION_SAVED" ? <details><summary className="cursor-pointer">{describe(e)}</summary><div className="mt-2 grid gap-3 sm:grid-cols-2"><div><p className="text-xs font-semibold text-slate-500">Đầu vào</p><pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-xs">{String(e.payload.input_description ?? "")}</pre></div><div><p className="text-xs font-semibold text-slate-500">Đầu ra</p><pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-xs">{String(e.payload.output_description ?? "")}</pre></div></div></details> : describe(e)}</td></tr>
                  ))}
                </tbody></table>
            </div>
          </CardContent></Card>
          <Card><CardContent className="space-y-4 pt-6">
            <h3 className="font-semibold">{tt.session.snapshot}</h3>
            <div className="flex flex-wrap gap-2">
              {points.map((p) => (
                <button
                  key={p.snapshotId}
                  type="button"
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${p.sequence === at ? "bg-blue-600 text-white" : checks[p.snapshotId]?.status === "mismatch" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}
                  onClick={() => setPos(p.sequence)}
                  data-testid="snapshot-marker"
                  data-event-type={p.eventType}
                  data-sequence={p.sequence}
                >
                  #{p.sequence} {tt.eventType[p.eventType] ?? p.eventType}
                </button>
              ))}
            </div>
            <h3 className="font-semibold">{tt.session.runs}</h3>
            {timeline.runs.length === 0 && <p className="text-sm text-slate-500">—</p>}
            {timeline.runs.map((r) => {
              const ev = events.find((e) => e.event_type === "RUN_REQUESTED" && e.payload.run_id === r.id);
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-2" data-testid="run-item" data-status={r.status}>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700">
                    {r.verdict ? (t.verdicts[r.verdict] ?? r.verdict) : r.status}
                  </span>
                  <span className="text-xs">{fmtTime(r.created_at)}</span>
                  {ev && (
                    <Button size="sm" variant="ghost" onClick={() => setPos(ev.sequence_number)}>
                      {tt.session.goTo}
                    </Button>
                  )}
                </div>
              );
            })}
            <h3 className="font-semibold">{tt.student.signals}</h3>
            {timeline.signals.length === 0 && <p className="text-sm text-slate-500">{tt.student.noSignals}</p>}
            {timeline.signals.map((sig) => (
              <SignalCard
                key={sig.id}
                classId={classId}
                signal={sig}
                onGoTo={(x) => {
                  const seq = signalSequence(events, x);
                  if (seq !== null) setPos(Math.min(seq, last));
                }}
              />
            ))}
            <Annotations studentId={studentId} sessionId={sessionId} signals={timeline.signals} />
          </CardContent></Card>
      </div>
    </div>
  );
}

/** Language of the session from PROBLEM_OPENED (the session row carries it too, via the timeline). */
function timelineLanguage(events: ReplayEvent[]): string {
  const opened = events.find((e) => e.event_type === "PROBLEM_OPENED");
  return typeof opened?.payload.language === "string" ? opened.payload.language : "";
}
