import { api, call, requestJson, type Schemas } from "../../api/client";
import { ApiError } from "../../api/errors";
import { lineCount } from "../../trace";

export type Session = Schemas["SessionResponse"];
export type Run = Schemas["RunResponse"];
export type Submission = Schemas["SubmissionResponse"];
export type Problem = Schemas["ProblemResponse"];
export type AIChatExchange = { id: string; question: string; answer: string; created_at: string };
export { ApiError };

const path = (session_id: string) => ({ params: { path: { session_id } } });

export const getProblem = (problem_id: string) => call(api.GET("/api/v1/problems/{problem_id}", { params: { path: { problem_id } } }));

export const getSamples = (problem_id: string) =>
  call(api.GET("/api/v1/problems/{problem_id}/samples", { params: { path: { problem_id } } }));

export const getStudentAssignmentSettings = (class_id: string, problem_id: string) =>
  call(api.GET("/api/v1/my/classes/{class_id}/assignments/{problem_id}", { params: { path: { class_id, problem_id } } }));

export const getAIChatHistory = (sessionId: string) =>
  requestJson<{ items: AIChatExchange[] }>(`/api/v1/my/exam-sessions/${encodeURIComponent(sessionId)}/ai-chat`, "GET");

export const askAITutor = (sessionId: string, question: string) =>
  requestJson<AIChatExchange>(`/api/v1/my/exam-sessions/${encodeURIComponent(sessionId)}/ai-chat`, "POST", { question });

export const startSession = (problem_id: string, language: string, class_id?: string) => class_id
  ? call(api.POST("/api/v1/my/practice/sessions", { body: { problem_id, language, class_id } }))
  : call(api.POST("/api/v1/my/practice/sessions", { body: { problem_id, language } }));

/** Newest ACTIVE practice session of this problem, if any (docs/46 D10). */
export async function findActiveSession(problemId: string): Promise<Session | null> {
  const size = 100;
  for (let page = 1; ; page++) {
    const res = await call(api.GET("/api/v1/my/practice/sessions", { params: { query: { page, size } } }));
    const active = res.items.find((s) => s.problem_id === problemId && s.status === "ACTIVE");
    if (active) return active;
    if (!res.items.length || page * size >= res.total) return null;
  }
}

export const endSession = (session_id: string, lastSequence?: number) =>
  call(
    api.POST("/api/v1/my/practice/sessions/{session_id}/end", {
      ...path(session_id),
      body: { termination_source: "STUDENT", last_sequence_number: lastSequence ?? null },
    }),
  );

export const endExamSession = (session_id: string, lastSequence?: number) =>
  call(
    api.POST("/api/v1/my/exam-sessions/{session_id}/end", {
      ...path(session_id),
      body: { termination_source: "STUDENT", last_sequence_number: lastSequence ?? null },
    }),
  );

export const createSnapshot = (session_id: string, reason: "RUN" | "SUBMIT" | "CHECKPOINT", language: string, source_code: string) =>
  call(
    api.POST("/api/v1/my/coding-sessions/{session_id}/snapshots", {
      ...path(session_id),
      body: { reason, language, source_code, line_count: lineCount(source_code) },
    }),
  );

export const getLatestSnapshot = (session_id: string) =>
  call(api.GET("/api/v1/my/coding-sessions/{session_id}/latest-snapshot", path(session_id)));

export const recoverSession = (session_id: string) =>
  call(api.GET("/api/v1/my/coding-sessions/{session_id}/recovery", path(session_id)));

export const createRun = (session_id: string, snapshot_id: string, input: string) =>
  call(api.POST("/api/v1/my/coding-sessions/{session_id}/runs", { ...path(session_id), body: { snapshot_id, input } }));

export const getRun = (session_id: string, run_id: string) =>
  call(api.GET("/api/v1/my/coding-sessions/{session_id}/runs/{run_id}", { params: { path: { session_id, run_id } } }));

export const submit = (session_id: string, snapshot_id: string) =>
  call(api.POST("/api/v1/my/coding-sessions/{session_id}/submissions", { ...path(session_id), body: { snapshot_id } }));

export const getSubmission = (submission_id: string) =>
  call(api.GET("/api/v1/my/submissions/{submission_id}", { params: { path: { submission_id } } }));

export const isFinished = (status: string) => status === "COMPLETED" || status === "FAILED_INTERNAL";

/** Follow a received job until the worker finishes or the user leaves its workspace. */
export async function poll<T extends { status: string }>(
  fetchOnce: () => Promise<T>, onProgress: (value: T) => void, signal: AbortSignal,
): Promise<T> {
  let delay = 500;
  for (;;) {
    signal.throwIfAborted();
    try {
      const value = await fetchOnce();
      signal.throwIfAborted();
      onProgress(value);
      if (isFinished(value.status)) return value;
      delay = value.status === "PENDING" ? 1500 : 750;
    } catch (err) {
      if (!(err instanceof ApiError) || (err.status !== null && err.status < 500 && err.status !== 429)) throw err;
      delay = Math.min(delay * 2, 8000);
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

export const listRuns = (session_id: string) => call(api.GET("/api/v1/my/coding-sessions/{session_id}/runs", path(session_id)));
