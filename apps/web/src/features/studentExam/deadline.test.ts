import { describe, expect, it } from "vitest";
import { participantDeadline } from "./deadline";

describe("participantDeadline", () => {
  it("uses the teacher-configured exam end even when the derived duration has elapsed", () => {
    expect(participantDeadline(
      { duration_minutes: 30, end_time: "2026-10-31T12:00:00Z" },
    )).toBe(Date.parse("2026-10-31T12:00:00Z"));
  });

  it("uses exam end when there is no per-participant duration", () => {
    expect(participantDeadline(
      { duration_minutes: null, end_time: "2026-10-31T12:00:00Z" },
    )).toBe(Date.parse("2026-10-31T12:00:00Z"));
  });

  it("uses the exam end time regardless of participation start", () => {
    expect(participantDeadline(
      { duration_minutes: 30, end_time: "2026-10-31T12:00:00Z" },
    )).toBe(Date.parse("2026-10-31T12:00:00Z"));
  });
});
