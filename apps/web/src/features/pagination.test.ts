import { beforeEach, describe, expect, it, vi } from "vitest";
import { findActiveSession } from "./practice/practiceApi";
import { findExam } from "./studentExam/studentExamApi";
import { listProblems } from "./teacher/problemApi";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../api/client", () => ({ api: { GET: get }, call: async (value: unknown) => value }));

beforeEach(() => get.mockReset());

describe("list pagination", () => {
  it("finds an active practice session beyond the first 100", async () => {
    get.mockImplementation(async (_route: string, options: { params: { query: { page: number } } }) => ({
      total: 101,
      items: options?.params?.query?.page === 1
        ? Array.from({ length: 100 }, (_, index) => ({ id: String(index), problem_id: "other", status: "ACTIVE" }))
        : [{ id: "wanted", problem_id: "target", status: "ACTIVE" }],
    }));
    expect((await findActiveSession("target"))?.id).toBe("wanted");
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls.map((args) => args[1]?.params?.query?.page)).toEqual([1, 2]);
  });

  it("finds a directly opened student exam beyond the first page", async () => {
    get.mockImplementation(async (_route: string, options: { params: { query: { page: number } } }) => ({
      total: 21,
      items: options?.params?.query?.page === 1
        ? Array.from({ length: 20 }, (_, index) => ({ id: String(index) }))
        : [{ id: "wanted" }],
    }));
    expect((await findExam("wanted"))?.id).toBe("wanted");
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls.map((args) => args[1]?.params?.query?.page)).toEqual([1, 2]);
  });

  it("searches a later page of the teacher bank without downloading the full bank", async () => {
    get.mockResolvedValue({ total: 21, items: [{ id: "last" }] });
    const result = await listProblems({ page: 2, search: "target" });
    expect(result.items[0]?.id).toBe("last");
    expect(get).toHaveBeenCalledOnce();
    expect(get.mock.calls[0]?.[1]?.params?.query).toMatchObject({ page: 2, search: "target", size: 20 });
  });
});
