import { describe, expect, it } from "vitest";
import { visibleCases } from "./SubmissionDetailPage";

describe("student submission result projection", () => {
  it("shows I/O only for sample cases even if an API payload includes hidden I/O", () => {
    const cases = visibleCases({ testcases: [
      { order_index: 1, is_sample: true, verdict: "ACCEPTED", input: "1 2", expected_output: "3", stdout: "3" },
      { order_index: 2, is_sample: false, verdict: "WRONG_ANSWER", input: "SECRET", expected_output: "42", stdout: "0", stderr: "SECRET" },
    ] });
    expect(cases[0]?.input).toBe("1 2");
    expect(cases[1]).toMatchObject({ is_sample: false, verdict: "WRONG_ANSWER" });
    expect(JSON.stringify(cases[1])).not.toContain("SECRET");
    expect(cases[1]).not.toHaveProperty("input");
    expect(cases[1]).not.toHaveProperty("expected_output");
    expect(cases[1]).not.toHaveProperty("stdout");
  });
});
