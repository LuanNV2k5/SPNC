import { api, call, type Schemas } from "../../api/client";
import { rawJson } from "../../api/auth";
import type { ReplayEvent } from "../../trace";

export type Klass = Schemas["ClassResponse"];
export type Member = Schemas["MemberResponse"];
export type AttentionItem = Schemas["AttentionStudentItem"];
export type ObservedSession = Schemas["ObservedSessionItem"];
export type Signal = Schemas["SignalItem"];
export type Timeline = Schemas["TimelineResponse"];
export type Annotation = Schemas["AnnotationResponse"];
export type SignalStatus = "NEW" | "ACKNOWLEDGED" | "DISMISSED";
export type Exam = Schemas["ExamResponse"];
export type ExamAssignment = { id: string; exam_id: string; class_id: string; created_at: string };
export type ExamProblem = { id: string; exam_id: string; problem_id: string; order_index: number; max_score: number };
export type ClassAssignmentProgress = {
  problem_id: string; title: string; due_at: string | null; points_possible: number;
  student_count: number; submitted_count: number; passed_all_count: number; in_progress_count: number; not_started_count: number;
  students: Array<{ student_id: string; username: string; full_name: string | null; state: string; submission_id: string | null;
    session_id: string | null; submitted_at: string | null; score: number | null; score_possible: number; passed_tests: number;
    total_tests: number; run_count: number; fullscreen_exit_count: number }>;
};
export type ClassAssignmentSettings = { class_id: string; problem_id: string; title: string; due_at: string | null;
  points_possible: number; prevent_paste: boolean; fullscreen_required: boolean; allow_failed_submission: boolean; allow_submit_without_run: boolean };

export const listClassAssignments = (class_id: string) => call(api.GET("/api/v1/classes/{class_id}/assignments", { params: { path: { class_id } } }));
export const getClassAssignmentSettings = (class_id: string, problem_id: string) => call(api.GET("/api/v1/classes/{class_id}/assignments/{problem_id}/settings", { params: { path: { class_id, problem_id } } }));
export const updateClassAssignmentSettings = (class_id: string, problem_id: string, body: Omit<ClassAssignmentSettings, "class_id" | "problem_id" | "title">) =>
  call(api.PATCH("/api/v1/classes/{class_id}/assignments/{problem_id}/settings", { params: { path: { class_id, problem_id } }, body }));

/** Every teacher query key starts with "t" so a resync can refetch them all (docs/47 §3.4). */
export const keys = {
  all: ["t"] as const,
  classes: (page?: number) => page === undefined ? ["t", "classes"] as const : ["t", "classes", page] as const,
  klass: (c: string) => ["t", "class", c] as const,
  attention: (c: string, page?: number) => page === undefined ? ["t", "attention", c] as const : ["t", "attention", c, page] as const,
  members: (c: string, page?: number) => page === undefined ? ["t", "members", c] as const : ["t", "members", c, page] as const,
  sessions: (c: string, s: string, page?: number) => page === undefined ? ["t", "sessions", c, s] as const : ["t", "sessions", c, s, page] as const,
  signals: (c: string, s: string, page?: number) => page === undefined ? ["t", "signals", c, s] as const : ["t", "signals", c, s, page] as const,
  timeline: (sessionId: string) => ["t", "timeline", sessionId] as const,
  annotations: (studentId: string) => ["t", "annotations", studentId] as const,
  exams: (page?: number) => page === undefined ? ["t", "exams"] as const : ["t", "exams", page] as const,
  exam: (id: string) => ["t", "exam", id] as const,
  examClasses: (id: string) => ["t", "exam-classes", id] as const,
  examProblems: (id: string) => ["t", "exam-problems", id] as const,
  examObservation: (id: string, page = 1) => ["t", "exam-observation", id, page] as const,
};

export const teacherPageSize = 20;
export const listExams = (page = 1) => call(api.GET("/api/v1/exams", { params: { query: { page, size: teacherPageSize } } }));
export const getExam = (exam_id: string) => call(api.GET("/api/v1/exams/{exam_id}", { params: { path: { exam_id } } }));
export const createExam = (body: Schemas["ExamCreateRequest"]) => call(api.POST("/api/v1/exams", { body }));
export const updateExam = (exam_id: string, body: Schemas["ExamUpdateRequest"]) => call(api.PATCH("/api/v1/exams/{exam_id}", { params: { path: { exam_id } }, body }));
export const listExamClasses = async (exam_id: string) => await call(api.GET("/api/v1/exams/{exam_id}/classes", { params: { path: { exam_id } } })) as ExamAssignment[];
export const assignExamClass = (exam_id: string, class_id: string) => call(api.POST("/api/v1/exams/{exam_id}/classes", { params: { path: { exam_id } }, body: { class_id } }));
export const unassignExamClass = (exam_id: string, class_id: string) => call(api.DELETE("/api/v1/exams/{exam_id}/classes/{class_id}", { params: { path: { exam_id, class_id } } }));
export const listExamProblems = async (exam_id: string) => await call(api.GET("/api/v1/exams/{exam_id}/problems", { params: { path: { exam_id } } })) as ExamProblem[];
export const attachExamProblem = (exam_id: string, problem_id: string, order_index: number, max_score: number) => call(api.POST("/api/v1/exams/{exam_id}/problems", { params: { path: { exam_id } }, body: { problem_id, order_index, max_score } }));
export const detachExamProblem = (exam_id: string, problem_id: string) => call(api.DELETE("/api/v1/exams/{exam_id}/problems/{problem_id}", { params: { path: { exam_id, problem_id } } }));
export const publishExam = (exam_id: string) => call(api.POST("/api/v1/exams/{exam_id}/publish", { params: { path: { exam_id } } }));
export const cancelExam = (exam_id: string, reason: string) => call(api.POST("/api/v1/exams/{exam_id}/cancel", { params: { path: { exam_id } }, body: { reason } }));
export const deleteExam = (exam_id: string) => rawJson<void>(`/api/v1/exams/${exam_id}`, { method: "DELETE", auth: true });
export const reopenExam = (exam_id: string) => rawJson<Exam>(`/api/v1/exams/${exam_id}/reopen`, { method: "POST", auth: true });
export const getExamObservation = (exam_id: string, page = 1, size = 100) => call(api.GET("/api/v1/exams/{exam_id}/observation", { params: { path: { exam_id }, query: { page, size } } }));

const cs = (class_id: string, student_id: string) => ({ class_id, student_id });

export const listClasses = (page = 1) => call(api.GET("/api/v1/classes", { params: { query: { page, size: teacherPageSize } } }));
export const listAllClasses = async () => { const first = await listClasses(1); const items = [...first.items]; for (let page = 2; items.length < first.total; page++) { const next = await listClasses(page); if (!next.items.length) break; items.push(...next.items); } return { ...first, items }; };
export const getClass = (class_id: string) => call(api.GET("/api/v1/classes/{class_id}", { params: { path: { class_id } } }));
export const createClass = (name: string, academic_year: string) => call(api.POST("/api/v1/classes", { body: { name, academic_year } }));
export const updateClass = (class_id: string, body: Schemas["ClassUpdateRequest"]) => call(api.PATCH("/api/v1/classes/{class_id}", { params: { path: { class_id } }, body }));
export const removeMember = (class_id: string, student_id: string) => call(api.DELETE("/api/v1/classes/{class_id}/members/{student_id}", { params: { path: { class_id, student_id } } }));
export const rotateInvite = (class_id: string) =>
  call(api.POST("/api/v1/classes/{class_id}/invite-code/rotate", { params: { path: { class_id } } }));
export const listMembers = (class_id: string, page = 1) =>
  call(api.GET("/api/v1/classes/{class_id}/members", { params: { path: { class_id }, query: { page, size: teacherPageSize } } }));
export const getMember = (class_id: string, student_id: string) =>
  call(api.GET("/api/v1/classes/{class_id}/members/{student_id}", { params: { path: { class_id, student_id } } }));
export const listAttention = (class_id: string, page = 1) =>
  call(api.GET("/api/v1/classes/{class_id}/attention", { params: { path: { class_id }, query: { page, size: teacherPageSize } } }));
export const listAllAttention = async (classId: string) => {
  const first = await listAttention(classId);
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page++) {
    const next = await listAttention(classId, page);
    if (!next.items.length) break;
    items.push(...next.items);
  }
  return items;
};

export const listSessions = (class_id: string, student_id: string, page = 1) =>
  call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/sessions", { params: { path: cs(class_id, student_id), query: { page, size: teacherPageSize } } }));

export const listSignals = (class_id: string, student_id: string, filters: { status?: string; signal_type?: string; session_id?: string }, page = 1) =>
  call(
    api.GET("/api/v1/classes/{class_id}/students/{student_id}/signals", {
      params: { path: cs(class_id, student_id), query: { page, size: teacherPageSize, ...filters } },
    }),
  );

export const setSignalStatus = (class_id: string, student_id: string, signal_id: string, status: SignalStatus) =>
  call(api.PATCH("/api/v1/classes/{class_id}/students/{student_id}/signals/{signal_id}", { params: { path: { ...cs(class_id, student_id), signal_id } }, body: { status } }));

const PAGE = 1000;

/** Timeline plus every remaining trace event (docs/47 §3.3 step 1). */
export async function loadTimeline(
  class_id: string,
  student_id: string,
  session_id: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ timeline: Timeline; events: ReplayEvent[] }> {
  const path = { ...cs(class_id, student_id), session_id };
  const timeline = await call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/sessions/{session_id}/timeline", { params: { path, query: { skip: 0, limit: PAGE } } }));
  const events: ReplayEvent[] = [...timeline.events];
  onProgress?.(events.length, timeline.total_events);
  while (events.length < timeline.total_events) {
    const page = await call(
      api.GET("/api/v1/classes/{class_id}/students/{student_id}/sessions/{session_id}/trace-events", { params: { path, query: { skip: events.length, limit: PAGE } } }),
    );
    if (!page.items.length) break;
    events.push(...page.items);
    onProgress?.(events.length, timeline.total_events);
  }
  return { timeline, events };
}

export const getSnapshot = (class_id: string, student_id: string, session_id: string, snapshot_id: string) =>
  call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/sessions/{session_id}/snapshots/{snapshot_id}", { params: { path: { ...cs(class_id, student_id), session_id, snapshot_id } } }));

export const getSubmissionDetail = (class_id: string, student_id: string, submission_id: string) =>
  call(api.GET("/api/v1/classes/{class_id}/students/{student_id}/submissions/{submission_id}", { params: { path: { class_id, student_id, submission_id } } }));

export const listAnnotations = (student_id: string, session_id?: string, page = 1) =>
  call(api.GET("/api/v1/annotations", { params: { query: { student_id, session_id, page, size: teacherPageSize } } }));
export const createAnnotation = (body: { student_id: string; session_id?: string; signal_id?: string; content: string }) =>
  call(api.POST("/api/v1/annotations", { body }));
export const updateAnnotation = (annotation_id: string, content: string) =>
  call(api.PATCH("/api/v1/annotations/{annotation_id}", { params: { path: { annotation_id } }, body: { content } }));
export const deleteAnnotation = (annotation_id: string) => call(api.DELETE("/api/v1/annotations/{annotation_id}", { params: { path: { annotation_id } } }));
