import { api, call } from "../../api/client";

export const listExams = (page = 1) => call(api.GET("/api/v1/my/exams", { params: { query: { page, size: 20 } } }));
export async function findExam(examId: string) {
  for (let page = 1; ; page++) {
    const result = await listExams(page);
    const found = result.items.find((exam) => exam.id === examId);
    if (found) return found;
    if (!result.items.length || page * 20 >= result.total) return null;
  }
}
export const getParticipation = (exam_id: string) =>
  call(api.GET("/api/v1/my/exams/{exam_id}/participation", { params: { path: { exam_id } } }));
export const startParticipation = (exam_id: string) =>
  call(api.POST("/api/v1/my/exams/{exam_id}/start", { params: { path: { exam_id } } }));
export const listExamProblems = (exam_id: string) =>
  call(api.GET("/api/v1/my/exams/{exam_id}/problems", { params: { path: { exam_id } } }));
export const startExamSession = (participation_id: string, problem_id: string, language: string) =>
  call(api.POST("/api/v1/my/exam-sessions", {
    params: { query: { participation_id } },
    body: { problem_id, language },
  }));
export const finalizeExam = (exam_id: string) =>
  call(api.POST("/api/v1/my/exams/{exam_id}/finalize", { params: { path: { exam_id } } }));
