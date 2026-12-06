import { expect, request, test } from "@playwright/test";
import { adminToken, createUser, FINAL_PW, latestSessionId, setupProblem, typeInEditor, uiLogin, waitTraceFlushed } from "./helpers";

test("V1 indicators show first run delay and consecutive distinct failures in the teacher timeline", async ({ page }) => {
  test.setTimeout(360000);
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const outsider = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const studentHeaders = { Authorization: `Bearer ${student.token}` };
  const teacherHeaders = { Authorization: `Bearer ${teacher.token}` };
  const started = await api.post("/api/v1/my/practice/sessions", { headers: studentHeaders, data: { problem_id: problemId, language: "PYTHON3" } });
  expect(started.status()).toBe(201);
  const sessionId = (await started.json()).id as string;
  const timelineUrl = `/api/v1/classes/${classId}/students/${student.id}/sessions/${sessionId}/timeline`;
  const allEventsUrl = `/api/v1/classes/${classId}/students/${student.id}/timeline`;
  const openedAt = new Date();
  const recorded = await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, { headers: studentHeaders, data: { events: [{ sequence_number: 1, event_type: "PROBLEM_OPENED", client_timestamp: openedAt.toISOString(), payload: { problem_id: problemId, language: "PYTHON3", clock_id: "test-clock" } }] } });
  expect(recorded.status()).toBe(200);
  expect((await (await api.get(allEventsUrl, { headers: teacherHeaders })).json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ session_id: sessionId, event_type: "PROBLEM_OPENED" })]));
  expect((await api.get(allEventsUrl, { headers: studentHeaders })).status()).toBe(403);
  expect((await api.get(allEventsUrl, { headers: { Authorization: `Bearer ${outsider.token}` } })).status()).toBe(403);
  const scratch = `/api/v1/my/coding-sessions/${sessionId}/scratchpad`;
  expect((await api.put(scratch, { headers: studentHeaders, data: { content: "private", client_timestamp: new Date().toISOString() } })).status()).toBe(404);
  expect((await api.get(scratch, { headers: studentHeaders })).status()).toBe(404);
  expect((await api.get(`/api/v1/classes/${classId}/students/${student.id}/sessions/${sessionId}/scratchpad`, { headers: teacherHeaders })).status()).toBe(404);
  expect((await api.get(`/api/v1/classes/${classId}/students/${student.id}/sessions/${sessionId}/scratchpad/history`, { headers: teacherHeaders })).status()).toBe(404);
  const metrics = async () => (await (await api.get(timelineUrl, { headers: teacherHeaders })).json()).session;
  expect(await metrics()).toMatchObject({ first_run_delay_seconds: null, consecutive_run_failures: 0 });
  const clicked = await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, { headers: studentHeaders, data: { events: [{ sequence_number: 2, event_type: "RUN_CLICKED", client_timestamp: new Date(openedAt.getTime() + 5000).toISOString(), payload: { clock_id: "test-clock" } }] } });
  expect(clicked.status()).toBe(200);
  const run = async (source: string, expected: string) => {
    const snapshot = await api.post(`/api/v1/my/coding-sessions/${sessionId}/snapshots`, { headers: studentHeaders, data: { reason: "RUN", language: "PYTHON3", source_code: source, line_count: 1 } });
    expect(snapshot.status()).toBe(200);
    const created = await api.post(`/api/v1/my/coding-sessions/${sessionId}/runs`, { headers: studentHeaders, data: { snapshot_id: (await snapshot.json()).id, input: "1 2\n" } });
    expect(created.status()).toBe(200);
    const runId = (await created.json()).id as string;
    await expect.poll(async () => (await (await api.get(`/api/v1/my/coding-sessions/${sessionId}/runs/${runId}`, { headers: studentHeaders })).json()).verdict, { timeout: 120000 }).toBe(expected);
  };
  await run("print(\n", "COMPILE_ERROR");
  await run("print(1 / 0)\n", "RUNTIME_ERROR");
  await run("raise ValueError('third')\n", "RUNTIME_ERROR");
  await run("raise TypeError('fourth')\n", "RUNTIME_ERROR");
  const recordedEvents = (await (await api.get(allEventsUrl, { headers: teacherHeaders })).json()).items;
  expect(recordedEvents).toEqual(expect.arrayContaining([expect.objectContaining({ event_type: "RUN_RESULT_SERVER", verdict: "COMPILE_ERROR" })]));
  await expect.poll(async () => (await metrics()).consecutive_run_failures).toBe(4);
  const signalUrl = `/api/v1/classes/${classId}/students/${student.id}/signals?session_id=${sessionId}&signal_type=REPEATED_FAILURE`;
  const firstRunDelay = (await metrics()).first_run_delay_seconds as number;
  expect(firstRunDelay).toBe(5);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto(`/teacher/classes/${classId}/students/${student.id}`);
  await expect(page.getByText("Dòng thời gian học sinh")).toBeVisible();
  await expect(page.getByText(/Mở đề · PW Sum/)).toBeVisible();
  await page.goto(`/teacher/classes/${classId}/students/${student.id}/sessions/${sessionId}`);
  await expect(page.getByText(/Lỗi chạy liên tiếp: 4/)).toBeVisible();
  await expect(page.getByText(/Chạy thử đầu tiên: \d+ giây sau khi mở đề/)).toBeVisible();
  await run("print(sum(map(int, input().split())))\n", "ACCEPTED");
  await expect.poll(async () => (await metrics()).consecutive_run_failures).toBe(0);
  expect((await metrics()).first_run_delay_seconds).toBe(firstRunDelay);
  await expect.poll(async () => (await (await api.get(signalUrl, { headers: teacherHeaders })).json()).items.some((signal: { evidence: { failed_count: number } }) => signal.evidence.failed_count === 4), { timeout: 160000, intervals: [5000] }).toBe(true);
  await page.reload();
  await expect(page.getByText(/Lỗi chạy liên tiếp: 0/)).toBeVisible();
  await expect(page.getByText("Chạy thử chưa đạt 4 lần liên tiếp")).toBeVisible();
  await api.dispose();
});

test("run click and failure survive a failed snapshot request and reload", async ({ page }) => {
  test.setTimeout(180000);
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/practice/problems/${problemId}`);
  await page.getByTestId("start-session").click();
  await expect(page.getByTestId("problem-statement")).toBeVisible();
  await typeInEditor(page, "print(42)\n");
  await page.route("**/snapshots", (route) => route.abort("internetdisconnected"), { times: 1 });
  await page.getByRole("button", { name: "Chạy thử" }).click();
  await expect(page.getByTestId("error-alert").first()).toBeVisible();
  await waitTraceFlushed(page);
  const sessionId = await latestSessionId(student, problemId);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const url = `/api/v1/classes/${classId}/students/${student.id}/sessions/${sessionId}/timeline`;
  const headers = { Authorization: `Bearer ${teacher.token}` };
  const timeline = await (await api.get(url, { headers })).json();
  expect(timeline.events.map((event: { event_type: string }) => event.event_type)).toEqual(expect.arrayContaining(["PROBLEM_OPENED", "RUN_CLICKED", "RUN_REQUEST_FAILED"]));
  const opened = timeline.events.find((event: { event_type: string }) => event.event_type === "PROBLEM_OPENED");
  const clicked = timeline.events.find((event: { event_type: string }) => event.event_type === "RUN_CLICKED");
  const expectedDelay = (Date.parse(clicked.client_timestamp) - Date.parse(opened.client_timestamp)) / 1000;
  expect(timeline.session.first_run_delay_seconds).toBeCloseTo(expectedDelay, 3);
  await page.reload();
  await expect(page.getByTestId("problem-statement")).toBeVisible();
  await page.getByRole("button", { name: "Chạy thử" }).click();
  await expect(page.getByTestId("run-result")).toBeVisible({ timeout: 90000 });
  await waitTraceFlushed(page);
  await api.dispose();
});

test("problem is not exposed when the opening event cannot be saved locally", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId } = await setupProblem(teacher, student);
  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/practice/problems/${problemId}`);
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "events") throw new Error("Simulated storage failure");
      return original.apply(this, args);
    };
  });
  await page.getByTestId("start-session").click();
  await expect(page.getByTestId("error-alert").first()).toBeVisible();
  await expect(page.getByTestId("problem-statement")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chạy thử" })).toBeDisabled();
});

test("teacher sees why elapsed time cannot be calculated across clocks", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const headers = { Authorization: `Bearer ${student.token}` };
  const started = await api.post("/api/v1/my/practice/sessions", { headers, data: { problem_id: problemId, language: "PYTHON3" } });
  expect(started.status()).toBe(201);
  const sessionId = (await started.json()).id as string;
  const timestamp = new Date().toISOString();
  const events = [
    { sequence_number: 1, event_type: "PROBLEM_OPENED", client_timestamp: timestamp, payload: { problem_id: problemId, language: "PYTHON3", clock_id: "device-one" } },
    { sequence_number: 2, event_type: "RUN_CLICKED", client_timestamp: timestamp, payload: { clock_id: "device-two" } },
  ];
  expect((await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, { headers, data: { events } })).status()).toBe(200);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto(`/teacher/classes/${classId}/students/${student.id}/sessions/${sessionId}`);
  await expect(page.getByText(/Hai mốc đến từ các phiên đồng hồ khác nhau/)).toBeVisible();
  await api.dispose();
});

test("V1 idle interval appears for the class teacher", async () => {
  test.setTimeout(240000);
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL: process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080" });
  const adminHeaders = { Authorization: `Bearer ${admin}` };
  const studentHeaders = { Authorization: `Bearer ${student.token}` };
  const teacherHeaders = { Authorization: `Bearer ${teacher.token}` };
  const original = await (await api.get("/api/v1/admin/settings", { headers: adminHeaders })).json();
  let sessionId: string;
  try {
    const changed = await api.patch("/api/v1/admin/settings", { headers: adminHeaders, data: { retention_days: original.retention_days, idle_threshold_minutes: 1 } });
    expect(changed.ok()).toBeTruthy();
    const started = await api.post("/api/v1/my/practice/sessions", { headers: studentHeaders, data: { problem_id: problemId, language: "PYTHON3" } });
    expect(started.status()).toBe(201);
    sessionId = (await started.json()).id as string;
  } finally {
    const restored = await api.patch("/api/v1/admin/settings", { headers: adminHeaders, data: { retention_days: original.retention_days, idle_threshold_minutes: original.idle_threshold_minutes } });
    expect(restored.ok()).toBeTruthy();
  }
  const signalUrl = `/api/v1/classes/${classId}/students/${student.id}/signals?session_id=${sessionId}&signal_type=IDLE_DETECTED`;
  await expect.poll(async () => (await (await api.get(signalUrl, { headers: teacherHeaders })).json()).items.length, { timeout: 160000, intervals: [5000] }).toBeGreaterThan(0);
  const signals = (await (await api.get(signalUrl, { headers: teacherHeaders })).json()).items;
  expect(signals[0].evidence.duration_seconds).toBeGreaterThanOrEqual(60);
  await api.dispose();
});
