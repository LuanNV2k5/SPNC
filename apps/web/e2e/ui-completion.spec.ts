import { expect, request, test } from "@playwright/test";
import { adminToken, createUser, FINAL_PW, setupProblem, uiLogin } from "./helpers";

const baseURL = process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080";

test("teacher can edit class, remove a member, and navigate paginated classes", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const headers = { Authorization: `Bearer ${teacher.token}` };
  for (let index = 0; index < 20; index++) {
    const response = await api.post("/api/v1/classes", { data: { name: `Trang ${index}`, academic_year: "2026" }, headers });
    expect(response.status()).toBe(201);
  }
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto("/teacher/classes");
  await expect(page.getByRole("button", { name: "Trang sau" })).toBeVisible();
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByRole("row").filter({ hasText: "PW" })).toBeVisible();
  await page.goto(`/teacher/classes/${classId}`);
  await page.getByLabel("Tên lớp").fill("Lớp đã sửa");
  await page.getByRole("button", { name: "Lưu thông tin lớp" }).click();
  await expect(page.getByText("Đã cập nhật thông tin lớp.")).toBeVisible();
  await page.getByRole("tab", { name: /Danh sách|Thành viên|Học sinh/ }).click();
  const row = page.getByRole("row").filter({ hasText: student.username });
  await expect(row).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: "Loại khỏi lớp" }).click();
  await expect(page.getByText("Đã loại học sinh khỏi lớp.")).toBeVisible();
  const members = await api.get(`/api/v1/classes/${classId}/members`, { headers });
  expect((await members.json()).items).toHaveLength(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await api.dispose();
});

test("student can inspect a submission without hidden test I/O and reach password change on mobile", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const headers = { Authorization: `Bearer ${student.token}` };
  const session = await api.post("/api/v1/my/practice/sessions", { data: { problem_id: problemId, language: "PYTHON3" }, headers });
  const sessionId = (await session.json()).id as string;
  const snapshot = await api.post(`/api/v1/my/coding-sessions/${sessionId}/snapshots`, { data: { reason: "SUBMIT", language: "PYTHON3", source_code: "print(sum(map(int, input().split())))\n", line_count: 1 }, headers });
  const snapshotId = (await snapshot.json()).id as string;
  const submission = await api.post(`/api/v1/my/coding-sessions/${sessionId}/submissions`, { data: { snapshot_id: snapshotId }, headers });
  const submissionId = (await submission.json()).id as string;
  await expect.poll(async () => (await (await api.get(`/api/v1/my/submissions/${submissionId}`, { headers })).json()).status, { timeout: 60_000 }).toBe("COMPLETED");
  await uiLogin(page, student.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(student.username);
  await page.goto(`/student/progress/submissions/${submissionId}`);
  await expect(page.getByText("Kết quả từng bộ kiểm thử")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Mẫu #1" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Ẩn #2" })).toBeVisible();
  await expect(page.getByText("40 2")).toHaveCount(0);
  await page.route(`**/api/v1/my/submissions/${submissionId}`, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, result_visible: false, verdict: "ACCEPTED", score: 100, judge_result: { testcases: [{ is_sample: true, input: "SECRET" }] } } });
  });
  await page.reload();
  await expect(page.getByText("Kết quả đang ẩn theo cấu hình kỳ thi.")).toBeVisible();
  await expect(page.getByText("SECRET")).toHaveCount(0);
  await expect(page.getByText("Kết quả từng bộ kiểm thử")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.getByRole("button", { name: "Mở điều hướng" }).click();
  await page.getByRole("link", { name: /Đổi mật khẩu/ }).click();
  await expect(page.getByLabel("Mật khẩu hiện tại")).toBeVisible();
  await api.dispose();
});

test("admin sees names and must enter a retention reason", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const api = await request.newContext({ baseURL });
  const headers = { Authorization: `Bearer ${teacher.token}` };
  const klass = await api.post("/api/v1/classes", { data: { name: "Lớp quản trị", academic_year: "2026" }, headers });
  expect(klass.status()).toBe(201);
  const exam = await api.post("/api/v1/exams", { data: { title: "Kỳ thi giữ dữ liệu", start_time: new Date(Date.now() + 86400000).toISOString(), end_time: new Date(Date.now() + 90000000).toISOString(), duration_minutes: 30 }, headers });
  expect(exam.status()).toBe(201);
  const examId = (await exam.json()).id as string;
  const blankReason = await api.put(`/api/v1/admin/exams/${examId}/retention-hold`, { data: { hold: true, reason: "   " }, headers: { Authorization: `Bearer ${admin}` } });
  expect(blankReason.status()).toBe(422);
  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto("/admin?tab=classes");
  await expect(page.getByRole("row").filter({ hasText: "Lớp quản trị" })).toContainText(teacher.username);
  await page.goto("/admin?tab=exams");
  const row = page.getByRole("row").filter({ has: page.locator(`a[href="/admin?tab=exams&detailType=exam&detailId=${examId}"]`) });
  await row.getByRole("button", { name: "Giữ dữ liệu" }).click();
  await expect(page.getByRole("button", { name: "Xác nhận" })).toBeDisabled();
  await page.getByLabel("Lý do thực hiện").fill("Rà soát bài thi theo yêu cầu lớp");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText("Đã cập nhật trạng thái giữ dữ liệu.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.goto("/admin?tab=audit");
  await expect(page.getByRole("link", { name: /admin/i }).first()).toBeVisible();
  await api.dispose();
});

test("admin resets another user's password from the account list", async ({ page }) => {
  const admin = await adminToken();
  const student = await createUser(admin, "STUDENT", true);
  const api = await request.newContext({ baseURL });
  const oldLogin = await api.post("/api/v1/auth/login", { form: { username: student.username, password: FINAL_PW } });
  expect(oldLogin.status()).toBe(200);
  const oldRefresh = (await oldLogin.json()).refresh_token as string;

  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto("/admin?tab=users");
  const row = page.getByRole("row").filter({ hasText: student.username });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await page.getByLabel("Mật khẩu tạm mới").fill("Reset-Password-456!");
  await page.getByLabel("Nhập lại mật khẩu tạm").fill("Reset-Password-456!");
  const resetForm = page.locator("form").filter({ has: page.getByLabel("Mật khẩu tạm mới") });
  await resetForm.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
  await expect(page.getByText("Đã đặt lại mật khẩu")).toBeVisible();
  await expect(page.getByText("Reset-Password-456!")).toBeVisible();

  const headers = { Authorization: `Bearer ${admin}` };
  const user = await api.get(`/api/v1/admin/users/${student.id}`, { headers });
  expect((await user.json()).force_password_change).toBe(true);
  expect((await api.post("/api/v1/auth/refresh", { data: { refresh_token: oldRefresh } })).status()).toBe(401);
  expect((await api.post("/api/v1/auth/login", { form: { username: student.username, password: "Reset-Password-456!" } })).status()).toBe(200);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await api.dispose();
});

test("admin observes sessions and exports a complete trace without run I/O", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, problemTitle } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const headers = { Authorization: `Bearer ${student.token}` };
  const sessionResponse = await api.post("/api/v1/my/practice/sessions", { data: { problem_id: problemId, language: "PYTHON3" }, headers });
  expect(sessionResponse.status()).toBe(201);
  const sessionId = (await sessionResponse.json()).id as string;
  const trace = await api.post(`/api/v1/my/coding-sessions/${sessionId}/trace-events/batch`, { headers, data: { events: [
    { sequence_number: 1, event_type: "PROBLEM_OPENED", client_timestamp: new Date().toISOString(), payload: { source: "STUDENT" } },
    { sequence_number: 2, event_type: "EDITOR_CHANGED", client_timestamp: new Date().toISOString(), payload: { operation_type: "INSERT", range_offset: 0, range_length: 0, text: "print('hello')", editor_version: "2", input_source: "typing" } },
  ] } });
  expect(trace.status(), await trace.text()).toBe(200);

  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto("/admin?tab=observation");
  const row = page.getByRole("row").filter({ hasText: student.username }).filter({ hasText: problemTitle });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByText("Timeline phiên học")).toBeVisible();
  await expect(page.getByText("EDITOR_CHANGED")).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Xuất trace JSON" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).toBeTruthy();
  const exported = JSON.parse(await (await import("node:fs/promises")).readFile(path!, "utf8")) as { events: { event_type: string }[]; session: { id: string }; signals: unknown[] };
  expect(exported.session.id).toBe(sessionId);
  expect(exported.events.map((event) => event.event_type)).toEqual(["PROBLEM_OPENED", "EDITOR_CHANGED"]);
  expect(JSON.stringify(exported)).not.toMatch(/testcase_results|hidden_input|expected_output/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await api.dispose();
});

test("admin filters system statistics by class, date, and exam", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { classId, problemId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const session = await api.post("/api/v1/my/practice/sessions", {
    data: { problem_id: problemId, language: "PYTHON3" },
    headers: { Authorization: `Bearer ${student.token}` },
  });
  expect(session.status(), await session.text()).toBe(201);
  const classStats = await api.get(`/api/v1/admin/statistics?group_by=class&entity_id=${classId}`, { headers: { Authorization: `Bearer ${admin}` } });
  expect(classStats.status(), await classStats.text()).toBe(200);
  expect((await classStats.json()).classes[0].session_count).toBe(1);

  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto("/admin?tab=statistics");
  await expect(page.getByText("Lượt học sinh")).toBeVisible();
  await page.getByLabel("Tìm lớp hoặc người quản lý").fill(teacher.username);
  await expect(page.getByRole("row").filter({ hasText: teacher.username }).first()).toBeVisible();
  await page.getByLabel("Từ ngày").fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel("Đến ngày").fill(new Date().toISOString().slice(0, 10));
  await expect(page.getByRole("row").filter({ hasText: teacher.username }).first()).toBeVisible();
  await page.getByText("Theo kỳ thi", { exact: true }).click();
  await expect(page.getByText("Chưa có dữ liệu kỳ thi phù hợp với bộ lọc.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await api.dispose();
});

test("admin filters observation by class and session or signal status", async ({ page }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { classId, problemId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const headers = { Authorization: `Bearer ${student.token}` };
  const session = await api.post("/api/v1/my/practice/sessions", { data: { problem_id: problemId, language: "PYTHON3" }, headers });
  expect(session.status(), await session.text()).toBe(201);

  const adminHeaders = { Authorization: `Bearer ${admin}` };
  const byClass = await api.get(`/api/v1/admin/observation/sessions?class_id=${classId}&session_status=ACTIVE`, { headers: adminHeaders });
  expect(byClass.status()).toBe(200);
  expect((await byClass.json()).total).toBe(1);
  const byStatus = await api.get(`/api/v1/admin/observation/sessions?class_id=${classId}&session_status=ENDED`, { headers: adminHeaders });
  expect((await byStatus.json()).total).toBe(0);

  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page.getByTestId("current-user")).toBeVisible();
  await page.goto("/admin?tab=observation");
  await page.getByLabel("Tìm lớp").fill(teacher.username);
  const classFilter = page.getByLabel("Lọc theo lớp");
  await expect(classFilter).toBeEnabled();
  await classFilter.selectOption(classId);
  await expect(page.getByRole("row").filter({ hasText: student.username })).toBeVisible();
  await page.getByLabel("Trạng thái phiên").selectOption("ACTIVE");
  await expect(page.getByRole("row").filter({ hasText: student.username })).toBeVisible();
  await page.getByLabel("Loại dữ liệu").selectOption("signals");
  await page.getByLabel("Loại tín hiệu").selectOption("IDLE_DETECTED");
  await page.getByLabel("Trạng thái tín hiệu").selectOption("NEW");
  await expect(page.getByText("Chưa có tín hiệu phù hợp.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await api.dispose();
});
