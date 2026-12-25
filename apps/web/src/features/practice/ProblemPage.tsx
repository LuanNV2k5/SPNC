import { LoaderCircle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { difficultyLabel, languageLabel, t } from "../../i18n/vi";
import { ErrorAlert } from "../../ui/ErrorAlert";
import { useAuth } from "../auth/AuthContext";
import * as P from "./practiceApi";
import { getTraceStore } from "./traceStore";
import { Workspace } from "./Workspace";
import { activatePracticeFocus, deactivatePracticeFocus } from "./PracticeFocusGuard";

type View = { kind: "loading" } | { kind: "error" } | { kind: "choose" } | { kind: "active"; session: P.Session; content: string; recovered: boolean };

/**
 * The statement is shown only once a session is open (docs/47 D7): `opened_at` is then the moment
 * the student first sees it, which is the baseline FAST_FIRST_CODE measures from.
 */
function Statement({ problem, full }: { problem: P.Problem; full: boolean }) {
  const samples = useQuery({ queryKey: ["samples", problem.id], queryFn: () => P.getSamples(problem.id), enabled: full });
  const section = (label: string, text?: string | null) =>
    text ? (
      <div>
        <h4 className="font-semibold">{label}</h4>
        <p className="whitespace-pre-wrap">{text}</p>
      </div>
    ) : null;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold" data-testid="problem-title">
          {problem.title}
        </h2>
        {problem.difficulty && <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">{difficultyLabel[problem.difficulty] ?? problem.difficulty}</span>}
      </div>
      <div className="flex gap-2 text-xs text-slate-600"><span className="rounded-full border border-slate-200 px-3 py-1">{problem.time_limit_ms} ms</span><span className="rounded-full border border-slate-200 px-3 py-1">{problem.memory_limit_mb} MB</span></div>
      {!full && <p className="text-slate-500">{t.problem.statementAfterStart}</p>}
      {full && (
          <p className="whitespace-pre-wrap" data-testid="problem-statement">
            {problem.description}
          </p>
      )}
      {full && problem.input_format && <div className="rounded-xl bg-slate-50 p-4">{section(t.problem.input, problem.input_format)}</div>}
      {full && problem.output_format && <div className="rounded-xl bg-slate-50 p-4">{section(t.problem.output, problem.output_format)}</div>}
      {full && problem.constraints && <div className="rounded-xl bg-slate-50 p-4">{section(t.problem.constraints, problem.constraints)}</div>}
      {full && samples.data && samples.data.items.length > 0 && (
        <div>
          <h4 className="font-semibold">{t.problem.samples}</h4>
          {samples.data.items.map((s) => (
            <div key={s.order_index} className="mt-2 grid gap-2 sm:grid-cols-2"><pre className="overflow-auto rounded-xl bg-slate-100 p-3 text-sm">{s.input_data}</pre><pre className="overflow-auto rounded-xl bg-slate-100 p-3 text-sm">{s.expected_output}</pre></div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProblemPage() {
  const { problemId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const classId = searchParams.get("class_id") ?? undefined;
  const { user } = useAuth();
  const problem = useQuery({ queryKey: ["problem", problemId], queryFn: () => P.getProblem(problemId) });
  const assignment = useQuery({ queryKey: ["student-assignment", classId, problemId], queryFn: () => P.getStudentAssignmentSettings(classId!, problemId), enabled: Boolean(classId) });
  const [view, setView] = useState<View>({ kind: "loading" });
  const [language, setLanguage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [starting, setStarting] = useState(false);
  const [readySessionId, setReadySessionId] = useState<string | null>(null);

  // Resume the local draft first; another device can recover accepted server changes.
  const resolve = useCallback(async () => {
    setView({ kind: "loading" });
    setError(null);
    try {
      const active = await P.findActiveSession(problemId);
      if (active) {
        const store = await getTraceStore();
        const draft = await store.getDraft(active.id);
        if (draft) {
          setView({ kind: "active", session: active, content: draft.content, recovered: false });
          return;
        }
        const saved = await P.recoverSession(active.id);
        setView({ kind: "active", session: active, content: saved.source_code, recovered: saved.source !== "EMPTY" });
        return;
      }
      setView({ kind: "choose" });
    } catch (err) {
      setError(err);
      setView({ kind: "error" });
    }
  }, [problemId]);

  useEffect(() => {
    void resolve();
  }, [resolve]);
  useEffect(() => {
    if (user && view.kind === "active" && view.session.assignment_class_id && assignment.data?.fullscreen_required) {
      activatePracticeFocus(user.id, { sessionId: view.session.id, classId: view.session.assignment_class_id, problemId });
    }
  }, [view, assignment.data, user, problemId]);

  const languages = problem.data?.supported_languages ?? [];
  const chosen = language ?? languages[0] ?? null;

  const start = async () => {
    if (!chosen) return;
    setStarting(true);
    setError(null);
    try {
      if (classId && assignment.data?.fullscreen_required) {
        await document.documentElement.requestFullscreen();
        if (!document.fullscreenElement) throw new Error("Hãy bật toàn màn hình để bắt đầu bài tập.");
      }
      const session = await P.startSession(problemId, chosen, classId);
      setView({ kind: "active", session, content: "", recovered: false });
    } catch (err) {
      setError(err);
    } finally {
      setStarting(false);
    }
  };

  if (problem.isPending) return <div className="flex justify-center py-20" role="status" aria-label="Đang tải bài tập"><LoaderCircle className="animate-spin text-blue-600" /></div>;
  if (problem.error || !problem.data || !user) {
    return (
      <div className="space-y-4">
        <ErrorAlert error={problem.error} />
        <Button asChild variant="ghost"><Link to="/practice">{t.problem.backToList}</Link></Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {view.kind !== "active" && <Button asChild variant="ghost" size="sm"><Link to="/practice">{t.problem.backToList}</Link></Button>}
      {view.kind === "active" ? <Workspace key={view.session.id} session={view.session} userId={user.id} initialContent={view.content} requireIoExplanation={problem.data.require_io_explanation} preventPaste={assignment.data?.prevent_paste} problemContent={<Statement problem={problem.data} full={readySessionId === view.session.id} />} onReady={setReadySessionId} recovered={view.recovered} onClosed={() => { deactivatePracticeFocus(user.id, view.session.id); void resolve(); }} /> : <div className="student-coding-layout grid items-start gap-4 xl:grid-cols-[minmax(280px,1fr)_minmax(0,2fr)]">
      <div><Card className="md:sticky md:top-[88px]"><CardContent className="pt-6"><Statement problem={problem.data} full={false} /></CardContent></Card></div>
      <div>
        <ErrorAlert error={error} />
        {view.kind === "loading" && <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang tải phiên" />}
        {view.kind === "error" && <Button onClick={() => void resolve()} variant="outline">Thử tải lại phiên</Button>}
        {view.kind === "choose" && (
          <Card><CardContent className="space-y-4 pt-6">
            <div><h3 className="text-lg font-bold">Bắt đầu phiên làm bài</h3><p className="mt-1 text-sm text-slate-500">{t.problem.chooseLanguage}</p></div>
            <label htmlFor="practice-session-language" className="block text-sm font-semibold">{t.problem.chooseLanguage}</label><select id="practice-session-language" className="h-10 rounded-lg border border-input bg-white px-3 text-sm" value={chosen ?? ""} onChange={(event) => setLanguage(event.currentTarget.value)}>{languages.map((l) => <option key={l} value={l}>{languageLabel[l] ?? l}</option>)}</select>
            {classId && assignment.isPending && <p role="status" className="text-sm text-slate-500">Đang tải tùy chọn bài tập…</p>}
            <ErrorAlert error={assignment.error} />
            {classId && assignment.data?.due_at && <p className="text-sm text-slate-500">Hạn nộp: {new Date(assignment.data.due_at).toLocaleString("vi-VN")}</p>}
            <Button onClick={() => void start()} disabled={starting || !chosen || (Boolean(classId) && (assignment.isPending || Boolean(assignment.error)))} data-testid="start-session" size="lg">
              {t.problem.start}
            </Button>
          </CardContent></Card>
        )}
      </div>
    </div>}
    </div>
  );
}
