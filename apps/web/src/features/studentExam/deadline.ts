import type { Schemas } from "../../api/client";

export function participantDeadline(
  exam: Pick<Schemas["ExamResponse"], "end_time" | "duration_minutes">,
): number | null {
  return Date.parse(exam.end_time);
}
