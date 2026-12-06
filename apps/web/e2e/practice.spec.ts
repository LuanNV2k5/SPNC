import { expect, request, test } from "@playwright/test";
import { applyEditorChanges, type EditorChangedPayload } from "../src/trace/payloads";
import {
  FINAL_PW,
  SUM_PY,
  TEMP_PW,
  adminToken,
  createUser,
  editorText,
  expectContiguous,
  latestSessionId,
  serverTrace,
  setupProblem,
  snapshotSource,
  typeInEditor,
  uiLogin,
  waitTraceFlushed,
  type ServerEvent,
} from "./helpers";

const replay = (events: ServerEvent[]) =>
  applyEditorChanges(
    "",
    events.filter((e) => e.event_type === "EDITOR_CHANGED").map((e) => e.payload as EditorChangedPayload),
  );

test("AC-20A-02: forced password change before anything else, then the student home", async ({ page }) => {
  const admin = await adminToken();
  const student = await createUser(admin, "STUDENT", false);
  await uiLogin(page, student.username, TEMP_PW);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto("/practice");
  await expect(page).toHaveURL(/\/change-password$/);
  await page.getByLabel("Mật khẩu hiện tại").fill(TEMP_PW);
  await page.getByLabel(/^Mật khẩu mới/).fill(FINAL_PW);
  await page.getByLabel("Nhập lại mật khẩu mới").fill(FINAL_PW);
  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  // A reload keeps the session (refresh token, docs/46 D7)
  await page.reload();
  await expect(page.getByTestId("current-user")).toContainText(student.username);
});

test("AC-20A-07: open, edit, checkpoint, run, submit; the server trace is contiguous and complete", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);

  await uiLogin(page, student.username, FINAL_PW);
  await page.getByRole("navigation", { name: "Chức năng" }).getByRole("link", { name: "Bài tập", exact: true }).click();
  await expect(page.getByTestId("problem-table")).toBeVisible();
  await page.goto(`/practice/problems/${problemId}`);
  await page.getByTestId("start-session").click();
  await typeInEditor(page, SUM_PY);
  // Checkpoint cadence comes from the server (TRACE_CHECKPOINT_INTERVAL_SECONDS, default 60 s)
  await page.waitForTimeout(65_000);
  await waitTraceFlushed(page);

  await page.getByLabel("Dữ liệu vào cho lần chạy").fill("1 2\n");
  await page.getByRole("button", { name: "Chạy thử" }).click();
  await expect(page.getByTestId("run-result")).toBeVisible({ timeout: 90_000 });

  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Nộp bài" }).click();
  await expect(page.getByTestId("submission-result")).toHaveAttribute("data-verdict", "ACCEPTED", { timeout: 120_000 });

  const sessionId = await latestSessionId(student, problemId);
  const events = await serverTrace(teacher, classId, student.id, sessionId);
  expectContiguous(events);
  const types = new Set(events.map((e) => e.event_type));
  for (const t of ["PROBLEM_OPENED", "EDITOR_CHANGED", "SESSION_CHECKPOINT", "RUN_REQUESTED", "RUN_COMPLETED", "SUBMISSION_CREATED"]) {
    expect(types, t).toContain(t);
  }
  expect(events[0]!.event_type).toBe("PROBLEM_OPENED");
  // Submit ends the session: the server appends SUBMISSION_CREATED then SESSION_ENDED (docs/46 F9)
  expect(events.slice(-2).map((e) => e.event_type)).toEqual(["SUBMISSION_CREATED", "SESSION_ENDED"]);
  // Replaying the EDITOR_CHANGED diffs reproduces exactly the code that was submitted
  const submitted = events.find((e) => e.event_type === "SUBMISSION_CREATED")!.payload.code_snapshot_id as string;
  const source = await snapshotSource(teacher, classId, student.id, sessionId, submitted);
  expect(replay(events)).toBe(source);
  expect(source.split("\n").map((l) => l.trimEnd()).join("\n").trimEnd()).toBe(SUM_PY.trimEnd());
});

test("AC-20A-08: edits made while ingest fails survive a reload with no gap and no duplicate", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);

  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto(`/practice/problems/${problemId}`);
  await page.getByTestId("start-session").click();
  await typeInEditor(page, "x = 1\n");
  await waitTraceFlushed(page);

  await page.route("**/trace-events/batch", (route) => route.abort("internetdisconnected"));
  await typeInEditor(page, "y = 2\n");
  await expect(page.getByTestId("trace-status")).toHaveAttribute("data-phase", "retrying");
  await page.waitForTimeout(1500); // draft write is throttled to 1 s
  await page.reload();
  await page.unroute("**/trace-events/batch");

  await waitTraceFlushed(page);
  const content = await editorText(page);
  expect(content).toContain("x = 1");
  expect(content).toContain("y = 2");

  // A run snapshots the restored editor content: the trace must replay to exactly that code
  await page.getByRole("button", { name: "Chạy thử" }).click();
  await expect(page.getByTestId("run-result")).toBeVisible({ timeout: 90_000 });
  await waitTraceFlushed(page);

  const sessionId = await latestSessionId(student, problemId);
  const events = await serverTrace(teacher, classId, student.id, sessionId);
  expectContiguous(events);
  const runAt = events.findIndex((e) => e.event_type === "RUN_REQUESTED");
  const runSnapshot = events[runAt]!.payload.code_snapshot_id as string;
  expect(replay(events.slice(0, runAt))).toBe(await snapshotSource(teacher, classId, student.id, sessionId, runSnapshot));
});

test("V1: hiding the tab immediately persists the latest draft and flushes its trace", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId } = await setupProblem(teacher, student);

  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/practice/problems/${problemId}`);
  await page.getByTestId("start-session").click();
  await typeInEditor(page, "print('saved on hide')\n");
  const sessionId = await latestSessionId(student, problemId);

  // Simulate a browser backgrounding the page while the normal one-second draft
  // throttle is still pending.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("spnc-trace", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const content = await new Promise<string | undefined>((resolve, reject) => {
      const request = db.transaction("drafts").objectStore("drafts").get(id);
      request.onsuccess = () => resolve(request.result?.content);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return content;
  }, sessionId)).toContain("saved on hide");
  await waitTraceFlushed(page);

  await page.reload();
  await expect.poll(() => editorText(page)).toContain("saved on hide");
});

test("active practice session restores the latest server snapshot in a fresh browser profile", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const headers = { Authorization: `Bearer ${student.token}` };
  const started = await api.post("/api/v1/my/practice/sessions", {
    headers, data: { problem_id: problemId, language: "PYTHON3" },
  });
  expect(started.status(), await started.text()).toBe(201);
  const sessionId = (await started.json()).id as string;
  const saved = await api.post(`/api/v1/my/coding-sessions/${sessionId}/snapshots`, {
    headers, data: { reason: "CHECKPOINT", language: "PYTHON3", source_code: "print(42)\n", line_count: 1 },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  const traced = await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, {
    headers, data: { events: [
      { sequence_number: 1, event_type: "SESSION_CHECKPOINT", client_timestamp: new Date().toISOString(), payload: { code_snapshot_id: (await saved.json()).id } },
      { sequence_number: 2, event_type: "EDITOR_CHANGED", client_timestamp: new Date().toISOString(), payload: {
        operation_type: "REPLACE", range_offset: 6, range_length: 2, text: "43", editor_version: "2", input_source: "typing",
      } },
    ] },
  });
  expect(traced.status(), await traced.text()).toBe(200);

  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/practice/problems/${problemId}`);
  await expect(page.getByText("Đã khôi phục mã từ máy chủ.", { exact: false })).toBeVisible();
  await expect.poll(() => editorText(page)).toContain("print(43)");
  await expect.poll(async () => (await serverTrace(teacher, classId, student.id, sessionId))
    .some((event) => event.event_type === "SESSION_CHECKPOINT")).toBe(true);
  await waitTraceFlushed(page);
  const events = await serverTrace(teacher, classId, student.id, sessionId);
  expectContiguous(events);
  await api.dispose();
});

test("active practice session with trace but no snapshot restores the accepted code", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const headers = { Authorization: `Bearer ${student.token}` };
  const started = await api.post("/api/v1/my/practice/sessions", { headers, data: { problem_id: problemId, language: "PYTHON3" } });
  expect(started.status(), await started.text()).toBe(201);
  const sessionId = (await started.json()).id as string;
  const traced = await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, {
    headers, data: { events: [{ sequence_number: 1, event_type: "EDITOR_CHANGED", client_timestamp: new Date().toISOString(), payload: {
      operation_type: "INSERT", range_offset: 0, range_length: 0, text: "print(42)\n", editor_version: "1", input_source: "typing",
    } }] },
  });
  expect(traced.status(), await traced.text()).toBe(200);
  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/practice/problems/${problemId}`);
  await expect.poll(() => editorText(page)).toContain("print(42)");
  await api.dispose();
});

test("AC-20A-04/05: a teacher lands on the teacher home; a student page shows the backend 403 with a request id", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page).toHaveURL(/\/teacher\/classes$/); // docs/47 §3.1 replaced the 20A placeholder
  await page.goto("/practice");
  const alert = page.getByTestId("error-alert");
  await expect(alert).toHaveAttribute("data-error-code", "FORBIDDEN_ROLE");
  await expect(alert.getByTestId("request-id")).not.toBeEmpty();
});

test("docs/47 D10: a refresh whose response is lost (page reloaded mid-rotation) does not log the user out", async ({ page }) => {
  const admin = await adminToken();
  const student = await createUser(admin, "STUDENT", true);
  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  // The server rotates the stored token, but the page never stores the successor
  const status = await page.evaluate(async () => {
    const r = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: localStorage.getItem("spnc.refresh_token") }),
    });
    return r.status;
  });
  expect(status).toBe(200);
  await page.reload();
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.reload();
  await expect(page.getByTestId("current-user")).toContainText(student.username);
});

test("student navigation on desktop and mobile", async ({ page }) => {
  const student = await createUser(await adminToken(), "STUDENT", true);
  await uiLogin(page, student.username, FINAL_PW);
  const nav = page.getByRole("navigation", { name: "Chức năng" });
  const labels = ["Trang chủ", "Bài tập", "Kỳ thi", "Lớp của tôi", "Tiến độ"];
  await expect(nav.getByRole("link")).toHaveText(labels);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const label of labels) {
      const link = nav.getByRole("link", { name: label, exact: true });
      await link.click();
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    }
    expect(await nav.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.getByRole("button", { name: "Menu tài khoản" }).click();
    await expect(page.getByRole("menuitem", { name: "Hồ sơ cá nhân" })).toBeVisible();
    await page.keyboard.press("Escape");
  }
});
