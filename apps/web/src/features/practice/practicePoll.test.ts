import { afterEach, expect, it, vi } from "vitest";
import { ApiError, poll } from "./practiceApi";

afterEach(() => vi.useRealTimers());

it("follows queued work beyond two minutes, then publishes running and completed states", async () => {
  vi.useFakeTimers();
  const start = Date.now();
  const read = async () => ({
    status: Date.now() - start < 125000 ? "PENDING" : Date.now() - start < 128000 ? "RUNNING" : "COMPLETED",
  });
  const progress = vi.fn();
  const result = poll(read, progress, new AbortController().signal);
  await vi.advanceTimersByTimeAsync(130000);
  expect((await result).status).toBe("COMPLETED");
  expect(progress).toHaveBeenCalledWith({ status: "RUNNING" });
});

it("retries a network failure and stops publishing after leaving the editor", async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const read = vi.fn().mockRejectedValueOnce(new ApiError(null, "NETWORK_ERROR", "", ""))
    .mockResolvedValue({ status: "PENDING" });
  const progress = vi.fn();
  const result = poll(read, progress, controller.signal);
  await vi.advanceTimersByTimeAsync(1000);
  controller.abort();
  const stopped = expect(result).rejects.toMatchObject({ name: "AbortError" });
  await vi.runAllTimersAsync();
  await stopped;
  expect(read).toHaveBeenCalledTimes(2);
  expect(progress).toHaveBeenCalledTimes(1);
});
