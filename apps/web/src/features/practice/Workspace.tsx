import { useQuery } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import Editor, { type OnMount } from "@monaco-editor/react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/errors";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { traceTransport } from "../../api/traceTransport";
import { t } from "../../i18n/vi";
import {
  acquireSessionLock,
  checkpointPayload,
  editorChangedPayloads,
  problemOpenedPayload,
  runCompletedPayload,
  runRequestedPayload,
  TraceRecorder,
  type InputSource,
  type RecorderStatus,
} from "../../trace";
import { ErrorAlert } from "../../ui/ErrorAlert";
import * as P from "./practiceApi";
import { getTraceStore } from "./traceStore";

const MONACO_LANGUAGE: Record<string, string> = { CPP17: "cpp", PYTHON3: "python" };
const DRAFT_THROTTLE_MS = 1000;

interface Props {
  session: P.Session;
  userId: string;
  initialContent: string;
  requireIoExplanation?: boolean;
  preventPaste?: boolean;
  aiTutorEnabled?: boolean;
  problemContent?: ReactNode;
  onReady(sessionId: string): void;
  recovered?: boolean;
  /** The session is over on the server (submitted or ended). */
  onClosed(): void;
}

async function acquireWithRetry(sessionId: string) {
  // A lock released by an unmounting component is freed asynchronously (StrictMode remounts)
  for (let i = 0; i < 5; i++) {
    const release = await acquireSessionLock(sessionId);
    if (release) return release;
    await new Promise((r) => setTimeout(r, 150));
  }
  return null;
}

function RunOutput({ run }: { run: P.Run }) {
  const r = (run.testcase_results ?? {}) as Record<string, unknown>;
  const fields = ["input", "stdout", "stderr", "compile_error_message", "runtime_error_message"].filter((k) => typeof r[k] === "string" && r[k]);
  return (
    <div className="space-y-2" data-testid="run-result">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-blue-50 px-3 py-1 text-blue-700">{run.status}</span>
        {run.verdict && <span className="rounded-full bg-slate-100 px-3 py-1">{t.verdicts[run.verdict] ?? run.verdict}</span>}
        {run.execution_memory_kb != null && <span>Bộ nhớ: {run.execution_memory_kb} KB</span>}
        {run.execution_time_ms != null && (
          <span>
            {t.problem.time}: {run.execution_time_ms} ms
          </span>
        )}
      </div>
      {fields.map((k) => (
        <div key={k}>
          <p className="text-xs text-slate-500">
            {k}
          </p>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-100 p-4 text-sm">{String(r[k])}</pre>
        </div>
      ))}
    </div>
  );
}

function SubmissionResult({ submission }: { submission: P.Submission }) {
  if (!submission.result_visible) return <p>{t.problem.resultHidden}</p>;
  const summary = (submission.judge_result ?? {}) as Record<string, unknown>;
  return (
    <div className="space-y-2" data-testid="submission-result" data-verdict={submission.verdict ?? ""}>
      {typeof summary.passed_count === "number" && typeof summary.total_count === "number"
        ? <p className="text-sm font-semibold">Đúng {summary.passed_count}/{summary.total_count} testcase</p>
        : <p className="text-sm text-slate-600">{submission.verdict ? t.verdicts[submission.verdict] ?? submission.verdict : submission.status}</p>}
    </div>
  );
}

/** Editor + trace capture + run/submit for one ACTIVE session (docs/46 §3.6). */
export function Workspace({ session, userId, initialContent, requireIoExplanation = false, preventPaste = false, aiTutorEnabled = false, problemContent, onReady, recovered = false, onClosed }: Props) {
  const [recorder, setRecorder] = useState<TraceRecorder | null>(null);
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  const [otherTab, setOtherTab] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [stdin, setStdin] = useState("");
  const [inputDescription, setInputDescription] = useState(session.student_input_description ?? "");
  const [outputDescription, setOutputDescription] = useState(session.student_output_description ?? "");
  const [savedInputDescription, setSavedInputDescription] = useState(session.student_input_description ?? "");
  const [savedOutputDescription, setSavedOutputDescription] = useState(session.student_output_description ?? "");
  const [ioReady, setIoReady] = useState(!requireIoExplanation || Boolean(session.student_input_description?.trim() && session.student_output_description?.trim()));
  const [savingIo, setSavingIo] = useState(false);
  const [busy, setBusy] = useState<"run" | "submit" | "end" | null>(null);
  const [run, setRun] = useState<P.Run | null>(null);
  const history = useQuery({
    queryKey: ["run-history", session.id],
    queryFn: () => P.listRuns(session.id),
    refetchInterval: busy === "run" ? 1500 : 10000,
  });
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const historicalRun = history.data?.find((item) => item.id === selectedRun);
  const [submission, setSubmission] = useState<P.Submission | null>(null);
  const [closed, setClosed] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiSending, setAiSending] = useState(false);
  const [aiError, setAiError] = useState<unknown>(null);
  const aiHistory = useQuery({
    queryKey: ["ai-chat-history", session.id],
    queryFn: () => P.getAIChatHistory(session.id),
    enabled: aiTutorEnabled,
  });

  const watch = useRef<AbortController | null>(null);
  const recRef = useRef<TraceRecorder | null>(null);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const pasteRef = useRef(false);
  const preventPasteRef = useRef(preventPaste);
  preventPasteRef.current = preventPaste;
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistDraftRef = useRef<() => Promise<void>>(async () => {});
  const lastSnapshotContent = useRef(initialContent);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const clockId = useRef(sessionStorage.getItem("spnc-trace-clock") ?? crypto.randomUUID());

  // Recorder lifecycle: single writer lock, open, PROBLEM_OPENED on a fresh session
  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | null = null;
    let rec: TraceRecorder | null = null;
    (async () => {
      release = await acquireWithRetry(session.id);
      if (cancelled) return release?.();
      if (!release) return setOtherTab(true);
      rec = await TraceRecorder.open({
        sessionId: session.id,
        userId,
        problemId: session.problem_id,
        language: session.language,
        store: await getTraceStore(),
        transport: traceTransport,
        onStatus: setStatus,
      });
      if (cancelled) return rec.dispose();
      sessionStorage.setItem("spnc-trace-clock", clockId.current);
      if (rec.lastSequence === 0) rec.record("PROBLEM_OPENED", { ...problemOpenedPayload(session.problem_id, session.language), clock_id: clockId.current });
      await rec.persist();
      if (cancelled) return rec.dispose();
      if (recovered) {
        // Anchor the recovered text in this device's trace before accepting edits.
        const snapshot = await P.createSnapshot(session.id, "CHECKPOINT", session.language, initialContent);
        if (cancelled) return rec.dispose();
        rec.record("SESSION_CHECKPOINT", checkpointPayload(snapshot.id));
      }
      recRef.current = rec;
      setRecorder(rec);
      onReadyRef.current(session.id);
    })().catch(setError);
    return () => {
      cancelled = true;
      watch.current?.abort();
      rec?.dispose();
      recRef.current = null;
      release?.();
    };
  }, [session.id, session.problem_id, session.language, userId, initialContent, recovered]);

  // Network and page lifecycle: retry when back online, flush when hidden, beacon on close
  useEffect(() => {
    if (!recorder) return;
    const online = () => recorder.kick();
    const hidden = () => {
      if (document.visibilityState === "hidden") {
        // Save the latest editor buffer as well as the event queue before the
        // browser backgrounds the tab. The regular draft write is throttled.
        void persistDraftRef.current();
        // Drain events created just before tab switch/close. kick() alone can run
        // before their IndexedDB writes finish, leaving them behind the normal
        // two-second batch timer while the browser is suspending this page.
        void recorder.flush(5_000).catch(() => recorder.beacon());
      }
    };
    const pagehide = () => recorder.beacon();
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", pagehide);
    return () => {
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", pagehide);
    };
  }, [recorder]);

  // Periodic CHECKPOINT snapshot when the code changed (REQ-TRACE-013)
  useEffect(() => {
    if (!recorder || closed) return;
    const id = setInterval(async () => {
      const content = editorRef.current?.getValue();
      if (content === undefined || content === lastSnapshotContent.current || recorder.stopped) return;
      try {
        const snap = await P.createSnapshot(session.id, "CHECKPOINT", session.language, content);
        lastSnapshotContent.current = content;
        recorder.record("SESSION_CHECKPOINT", checkpointPayload(snap.id));
      } catch {
        // Skipped; the next interval tries again (docs/46 §3.6)
      }
    }, recorder.checkpointIntervalSeconds * 1000);
    return () => clearInterval(id);
  }, [recorder, closed, session.id, session.language]);

  const saveDraft = useCallback(() => {
    if (draftTimer.current) return;
    draftTimer.current = setTimeout(async () => {
      draftTimer.current = null;
      const content = editorRef.current?.getValue();
      if (content === undefined) return;
      try {
        await (await getTraceStore()).putDraft({ session_id: session.id, user_id: userId, content, updated_at: new Date().toISOString() });
      } catch (err) {
        setError(err);
      }
    }, DRAFT_THROTTLE_MS);
  }, [session.id, userId]);

  const persistDraftNow = useCallback(async () => {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const content = editorRef.current?.getValue();
    if (content === undefined) return;
    try {
      await (await getTraceStore()).putDraft({ session_id: session.id, user_id: userId, content, updated_at: new Date().toISOString() });
    } catch (err) {
      setError(err);
    }
  }, [session.id, userId]);
  persistDraftRef.current = persistDraftNow;

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    const editorNode = editor.getDomNode();
    const isEditorTarget = (target: EventTarget | null) => target instanceof Node && Boolean(editorNode?.contains(target));
    const blockPaste = (event: ClipboardEvent) => {
      if (!preventPasteRef.current || !isEditorTarget(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const blockDrop = (event: DragEvent) => {
      if (!preventPasteRef.current || !isEditorTarget(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const blockPasteInput = (event: Event) => {
      if (!preventPasteRef.current || !isEditorTarget(event.target)) return;
      if ((event as InputEvent).inputType !== "insertFromPaste") return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const blockPasteShortcut = (event: KeyboardEvent) => {
      if (!preventPasteRef.current || !isEditorTarget(event.target)) return;
      const pasteShortcut = ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v")
        || (event.shiftKey && event.key === "Insert");
      if (!pasteShortcut) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    // Listen at document capture so browser paste, Monaco's context menu, drop,
    // and keyboard shortcuts are all stopped before Monaco edits its model.
    document.addEventListener("paste", blockPaste, true);
    document.addEventListener("drop", blockDrop, true);
    document.addEventListener("beforeinput", blockPasteInput, true);
    document.addEventListener("keydown", blockPasteShortcut, true);
    editor.onDidChangeModelContent((e) => {
      if (e.isFlush) return;
      const source: InputSource = pasteRef.current ? "paste" : e.isUndoing || e.isRedoing ? "other" : "typing";
      pasteRef.current = false;
      const rec = recRef.current;
      if (!rec) return;
      for (const payload of editorChangedPayloads(e.changes, e.versionId, source)) rec.record("EDITOR_CHANGED", payload);
      saveDraft();
    });
    editor.onDidDispose(() => {
      document.removeEventListener("paste", blockPaste, true);
      document.removeEventListener("drop", blockDrop, true);
      document.removeEventListener("beforeinput", blockPasteInput, true);
      document.removeEventListener("keydown", blockPasteShortcut, true);
    });
  };

  const flushOrExplain = async (rec: TraceRecorder): Promise<number> => {
    try {
      return await rec.flush();
    } catch {
      throw new ApiError(null, "TRACE_NOT_FLUSHED", t.problem.flushFailed, "");
    }
  };

  const ioDirty = inputDescription !== savedInputDescription || outputDescription !== savedOutputDescription;
  const ioMissingRequired = requireIoExplanation && !ioReady && (!inputDescription.trim() || !outputDescription.trim());
  const saveIoDescriptions = useCallback(async () => {
    const rec = recRef.current;
    if (!ioDirty) return true;
    if (!rec || ioMissingRequired || savingIo) return false;
    setSavingIo(true);
    setError(null);
    try {
      const sequence = rec.record("STUDENT_IO_DESCRIPTION_SAVED", {
        input_description: inputDescription,
        output_description: outputDescription,
      });
      if (sequence === null) throw new ApiError(null, "TRACE_NOT_FLUSHED", t.problem.flushFailed, "");
      await flushOrExplain(rec);
      setSavedInputDescription(inputDescription);
      setSavedOutputDescription(outputDescription);
      setIoReady(true);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setSavingIo(false);
    }
  }, [ioDirty, ioMissingRequired, inputDescription, outputDescription, savingIo]);

  // Persist each settled edit as a timestamped trace revision, in addition to
  // the explicit save button and the run/submit flush paths.
  useEffect(() => {
    if (!recorder || !ioDirty || ioMissingRequired || savingIo || (requireIoExplanation && !ioReady)) return;
    const timer = setTimeout(() => { void saveIoDescriptions(); }, 800);
    return () => clearTimeout(timer);
  }, [recorder, ioDirty, ioMissingRequired, savingIo, inputDescription, outputDescription, saveIoDescriptions, requireIoExplanation, ioReady]);

  const doRun = async () => {
    const rec = recorder;
    const content = editorRef.current?.getValue();
    if (!rec || content === undefined || !ioReady) return;
    rec.record("RUN_CLICKED", { clock_id: clockId.current });
    const controller = new AbortController();
    watch.current = controller;
    setBusy("run");
    setError(null);
    setRun(null);
    try {
      if (ioDirty && !(await saveIoDescriptions())) return;
      await rec.persist();
      const snap = await P.createSnapshot(session.id, "RUN", session.language, content);
      lastSnapshotContent.current = content;
      const created = await P.createRun(session.id, snap.id, stdin);
      rec.record("RUN_REQUESTED", runRequestedPayload(snap.id, created.id, stdin));
      setRun(created);
      void history.refetch();
      const done = await P.poll(() => P.getRun(session.id, created.id), setRun, controller.signal);
      rec.record("RUN_COMPLETED", runCompletedPayload(done));
      await history.refetch();
      setSelectedRun(done.id);
    } catch (err) {
      if (!controller.signal.aborted) {
        rec.record("RUN_REQUEST_FAILED", {});
        setError(err);
      }
    } finally {
      setBusy(null);
    }
  };

  const doSubmit = async () => {
    const rec = recorder;
    const content = editorRef.current?.getValue();
    if (!rec || content === undefined || !ioReady || !window.confirm(t.problem.submitConfirm)) return;
    const controller = new AbortController();
    watch.current = controller;
    setBusy("submit");
    setError(null);
    editorRef.current?.updateOptions({ readOnly: true });
    let received = false;
    try {
      if (ioDirty && !(await saveIoDescriptions())) return;
      await flushOrExplain(rec); // F9: submit has no flush guard on the server
      const snap = await P.createSnapshot(session.id, "SUBMIT", session.language, content);
      const created = await P.submit(session.id, snap.id);
      window.dispatchEvent(new CustomEvent("spnc-practice-focus-stop", { detail: session.id }));
      setClosed(true);
      received = true;
      setSubmission(created);
      await Promise.all([rec.finish().catch(setError), P.poll(() => P.getSubmission(created.id), setSubmission, controller.signal)]);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err);
      if (!received) editorRef.current?.updateOptions({ readOnly: false });
    } finally {
      setBusy(null);
    }
  };

  const doEnd = async () => {
    const rec = recorder;
    if (!rec || !window.confirm(t.problem.endConfirm)) return;
    setBusy("end");
    setError(null);
    try {
      await flushOrExplain(rec);
      if (session.is_exam_context) await P.endExamSession(session.id, rec.lastSequence);
      else await P.endSession(session.id, rec.lastSequence);
      setClosed(true);
      await rec.finish();
      onClosed();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const askAI = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = aiQuestion.trim();
    if (!question || aiSending) return;
    setAiSending(true);
    setAiError(null);
    try {
      await P.askAITutor(session.id, question);
      setAiQuestion("");
      await aiHistory.refetch();
    } catch (err) {
      setAiError(err);
    } finally {
      setAiSending(false);
    }
  };

  if (otherTab) return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">{t.problem.otherTab}</div>;

  const phase = status?.phase ?? "idle";
  return (
    <div className="student-workspace student-workspace-active">
      <Card className="student-workspace-statement gap-0 overflow-hidden">
        <div className="student-workspace-statement-heading">Đề</div>
        <CardContent className="student-workspace-statement-content">{problemContent ?? <p className="text-sm text-slate-500">Không có nội dung đề bài.</p>}</CardContent>
      </Card>
      {!error && status?.error && (phase === "failed" || phase === "closed" || phase === "auth") && <ErrorAlert error={status.error} />}
      {recovered && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Đã khôi phục mã từ máy chủ. Chỉnh sửa chưa đồng bộ trên thiết bị cũ có thể chưa xuất hiện.</p>}
      {!closed && <Card className="student-workspace-io gap-0 overflow-hidden"><CardContent className="space-y-2 p-3" data-testid="io-description-panel">
        <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Mô tả input / output</h3><span className="text-xs text-slate-500">{ioDirty ? "Chưa lưu" : ioReady ? "Đã ghi nhận" : "Cần ghi nhận"}</span></div>
        <div className="grid min-h-0 grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1"><span className="text-xs font-medium">Đầu vào{requireIoExplanation && <span className="text-red-600"> *</span>}</span><textarea aria-label="Mô tả đầu vào" maxLength={10_000} rows={2} className="student-workspace-description-input" value={inputDescription} onChange={(event) => setInputDescription(event.currentTarget.value)} /></label>
          <label className="min-w-0 space-y-1"><span className="text-xs font-medium">Đầu ra{requireIoExplanation && <span className="text-red-600"> *</span>}</span><textarea aria-label="Mô tả đầu ra" maxLength={10_000} rows={2} className="student-workspace-description-input" value={outputDescription} onChange={(event) => setOutputDescription(event.currentTarget.value)} /></label>
        </div>
        {ioDirty && <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => void saveIoDescriptions()} disabled={!recorder || savingIo || ioMissingRequired}>{savingIo ? "Đang ghi nhận…" : "Lưu mô tả"}</Button>}
      </CardContent></Card>}
      <div className="student-workspace-coding-row">
      <div className="student-workspace-editor-wrap">
        {ioReady ? <Card className="student-workspace-editor gap-0 overflow-hidden" data-testid="editor">
        {recorder ? <Editor
          height="100%"
          language={MONACO_LANGUAGE[session.language] ?? "plaintext"}
          defaultValue={initialContent}
          onMount={onMount}
          loading={<LoaderCircle className="animate-spin text-blue-600" />}
          options={{ minimap: { enabled: false }, readOnly: !recorder || closed, fontSize: 14, scrollBeyondLastLine: false, automaticLayout: true }}
        /> : <LoaderCircle className="animate-spin text-blue-600" role="status" aria-label="Đang mở trình soạn thảo" />}
      </Card> : <Card role="status" className="student-workspace-editor" data-testid="editor-locked"><CardContent className="py-8 text-center"><h3 className="font-semibold">Vùng viết code đang khóa</h3><p className="mt-1 text-sm text-slate-500">Điền và ghi nhận mô tả đầu vào, đầu ra để tiếp tục.</p></CardContent></Card>}
      </div>
      <div className="student-workspace-controls">
      <Card className="student-workspace-toolbar gap-0 overflow-hidden"><CardContent className="flex flex-wrap items-center justify-between gap-3 py-2.5">
        <span
          className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700"
          data-testid="trace-status"
          data-phase={phase}
          data-pending={status?.pending ?? 0}
        >
          {status ? t.trace[phase] : "Đang kết nối"}
          {status && status.pending > 0 ? ` · ${t.trace.pending(status.pending)}` : ""}
        </span>
        {!closed && <div className="flex flex-wrap gap-2">
          <Button onClick={() => void doRun()} disabled={!recorder || busy !== null || savingIo || !ioReady}>{t.problem.run}</Button>
          <Button onClick={() => void doSubmit()} disabled={!recorder || busy !== null || savingIo || !ioReady}>{t.problem.submit}</Button>
          <Button variant="outline" onClick={() => void doEnd()} disabled={!recorder || busy !== null}>{t.problem.end}</Button>
        </div>}
      </CardContent></Card>
      {aiTutorEnabled && <Card className="student-workspace-ai gap-0 overflow-hidden" data-testid="ai-tutor">
        <CardContent className="space-y-3 p-3">
          <div><h3 className="text-sm font-semibold">Trợ giúp AI · Gợi ý, không đưa đáp án</h3><p className="text-xs text-slate-500">AI đọc đề và câu hỏi của bạn; lịch sử được lưu trong phiên. Không gửi mã nguồn hay kết quả chấm.</p></div>
          <ErrorAlert error={aiError ?? aiHistory.error} />
          <div className="max-h-56 space-y-2 overflow-y-auto" aria-live="polite">
            {aiHistory.isPending && <p className="text-xs text-slate-500" role="status">Đang tải lịch sử trò chuyện…</p>}
            {aiHistory.data?.items.length === 0 && <p className="text-xs text-slate-500">Bạn chưa hỏi câu nào. Hãy mô tả điều đang vướng để nhận gợi ý từng bước.</p>}
            {aiHistory.data?.items.map((exchange) => <div key={exchange.id} className="space-y-1 rounded-lg bg-slate-50 p-2 text-sm">
              <p className="whitespace-pre-wrap"><span className="font-semibold">Bạn: </span>{exchange.question}</p>
              <p className="whitespace-pre-wrap"><span className="font-semibold text-blue-700">Gợi ý: </span>{exchange.answer}</p>
              <time className="block text-right text-[11px] text-slate-500" dateTime={exchange.created_at}>{new Date(exchange.created_at).toLocaleString("vi-VN")}</time>
            </div>)}
          </div>
          {!closed && <form className="flex items-end gap-2" onSubmit={(event) => void askAI(event)}>
            <label className="min-w-0 flex-1 space-y-1"><span className="text-xs font-medium">Câu hỏi của bạn</span><textarea value={aiQuestion} onChange={(event) => setAiQuestion(event.currentTarget.value)} maxLength={2000} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" placeholder="Ví dụ: Em nên bắt đầu phân tích bài này từ đâu?" /></label>
            <Button type="submit" size="sm" disabled={aiSending || !aiQuestion.trim()}>{aiSending ? "Đang hỏi…" : "Gửi câu hỏi"}</Button>
          </form>}
        </CardContent>
      </Card>}
      <div className="student-workspace-bottom">
          <Card className="student-workspace-stdin gap-0 overflow-hidden"><CardContent className="space-y-1.5 p-3"><div className="flex items-center justify-between gap-2"><label htmlFor="workspace-stdin" className="text-sm font-semibold">Input chạy thử</label><span className="text-xs text-slate-500">Không ảnh hưởng bài nộp</span></div><textarea id="workspace-stdin" className="student-workspace-stdin-input" value={stdin} onChange={(e) => setStdin(e.currentTarget.value)} rows={3} disabled={closed} /></CardContent></Card>
          <Card className="student-workspace-output gap-0 overflow-hidden"><CardContent className="flex min-h-0 flex-col gap-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{submission ? "Kết quả chấm bài" : "Kết quả chạy thử"}</h3>{run && !submission && <span className="text-xs text-slate-500">Lần chạy thử · {run.verdict ? t.verdicts[run.verdict] ?? run.verdict : run.status}</span>}</div>
            <ErrorAlert error={error ?? history.error} />
            {busy === "run" && !run && <p className="text-xs text-slate-500" role="status">{t.problem.running}</p>}
            {run && !submission && (P.isFinished(run.status) ? <RunOutput run={run} /> : <p className="text-xs text-slate-500">{run.status === "PENDING" ? "Đang chờ đến lượt chạy…" : t.problem.running}</p>)}
            {submission && <div className="border-t pt-2">{P.isFinished(submission.status) ? <SubmissionResult submission={submission} /> : <p className="text-xs text-slate-500">{submission.status === "PENDING" ? "Đang chờ chấm…" : t.problem.judging}</p>}<div className="mt-2 flex flex-wrap gap-2"><Button asChild size="sm" variant="outline"><Link to={`/student/progress/submissions/${submission.id}`}>Xem bài nộp</Link></Button><Button size="sm" variant="outline" onClick={onClosed}>{t.problem.newAttempt}</Button></div></div>}
            <details className="student-workspace-history"><summary>Lịch sử chạy thử{history.data?.length ? ` · ${history.data.length}` : ""}</summary><ErrorAlert error={history.error} />{history.isPending && <p role="status" className="text-xs">Đang tải lịch sử…</p>}{history.data?.length === 0 && <p className="text-xs text-slate-500">Chưa có lần chạy thử.</p>}<div className="student-workspace-history-list">{[...(history.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((item) => <Button key={item.id} variant={selectedRun === item.id ? "default" : "outline"} size="sm" className="h-auto justify-start whitespace-normal" onClick={() => setSelectedRun(item.id)}>{new Date(item.created_at).toLocaleTimeString("vi-VN")} · {item.verdict ? t.verdicts[item.verdict] : item.status}</Button>)}</div>{historicalRun && selectedRun !== run?.id && <RunOutput run={historicalRun} />}</details>
          </CardContent></Card>
      </div>
      </div>
      </div>
      <ErrorAlert error={error} />
    </div>
  );
}
