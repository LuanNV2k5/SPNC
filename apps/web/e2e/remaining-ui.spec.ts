import { expect, request, test } from "@playwright/test";
import { adminToken, createUser, FINAL_PW, setupProblem, SUM_PY, uiLogin } from "./helpers";

const baseURL = process.env.SPNC_WEB_URL ?? "http://127.0.0.1:8080";

test("remaining UI: admin can create and manage an account and browse admin sections", async ({ page }) => {
  await adminToken();
  await uiLogin(page, process.env.SPNC_E2E_ADMIN_USER ?? "admin", process.env.SPNC_E2E_ADMIN_NEW_PASSWORD!);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByText("Tài khoản", { exact: true }).first()).toBeVisible();

  await page.goto("/admin?tab=users");
  const username = `ui_admin_${Date.now()}`;
  const password = "Temp-UI-Password-2026!";
  await page.getByLabel("Tên đăng nhập").fill(username);
  await page.getByLabel("Email").fill(`${username}@spnc.io`);
  await page.getByLabel("Họ tên").fill(`UI ${username}`);
  await page.getByLabel("Mật khẩu tạm").fill(password);
  await page.getByLabel("Vai trò", { exact: true }).selectOption("STUDENT");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Tài khoản đã tạo" })).toContainText(password);

  const row = page.getByRole("row").filter({ hasText: username });
  await expect(row).toBeVisible();
  const rolePicker = row.getByLabel(`Vai trò của ${username}`);
  await page.once("dialog", (dialog) => void dialog.accept());
  await rolePicker.selectOption("TEACHER");
  await expect(rolePicker).toHaveValue("TEACHER");
  await page.once("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: "Khóa" }).click();
  await expect(row).toContainText("Đã khóa");
  await page.once("dialog", (dialog) => void dialog.accept());
  await row.getByRole("button", { name: "Mở khóa" }).click();
  await expect(row).toContainText("Hoạt động");

  for (const [tab, content] of [["classes", "Năm học"], ["exams", "Kỳ thi"], ["audit", "Mã yêu cầu"], ["settings", "Số ngày lưu trace"]]) {
    await page.goto(`/admin?tab=${tab}`);
    if (tab === "settings") await expect(page.getByLabel(content)).toBeVisible();
    else await expect(page.getByRole("columnheader", { name: content })).toBeVisible();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin?tab=users");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await expect(page.getByRole("button", { name: "Mở điều hướng" })).toBeVisible();
});

test("remaining UI: student submission history, points, and teacher class/exam statistics", async ({ browser }) => {
  const admin = await adminToken();
  const teacher = await createUser(admin, "TEACHER", true);
  const student = await createUser(admin, "STUDENT", true);
  const { problemId, classId } = await setupProblem(teacher, student);
  const api = await request.newContext({ baseURL });
  const studentHeaders = { Authorization: `Bearer ${student.token}` };
  const sessionResponse = await api.post("/api/v1/my/practice/sessions", { data: { problem_id: problemId, language: "PYTHON3" }, headers: studentHeaders });
  expect(sessionResponse.status(), await sessionResponse.text()).toBe(201);
  const sessionId = (await sessionResponse.json()).id as string;
  const snapshotResponse = await api.post(`/api/v1/my/coding-sessions/${sessionId}/snapshots`, { data: { reason: "SUBMIT", language: "PYTHON3", source_code: SUM_PY, line_count: 2 }, headers: studentHeaders });
  expect(snapshotResponse.status(), await snapshotResponse.text()).toBe(200);
  const snapshotId = (await snapshotResponse.json()).id as string;
  const submissionResponse = await api.post(`/api/v1/my/coding-sessions/${sessionId}/submissions`, { data: { snapshot_id: snapshotId }, headers: studentHeaders });
  expect(submissionResponse.status(), await submissionResponse.text()).toBe(201);
  const submissionId = (await submissionResponse.json()).id as string;
  await expect.poll(async () => {
    const response = await api.get(`/api/v1/my/submissions/${submissionId}`, { headers: studentHeaders });
    const result = await response.json();
    return result.status === "COMPLETED" ? result.verdict : result.status;
  }, { timeout: 60_000 }).toBe("ACCEPTED");

  const teacherHeaders = { Authorization: `Bearer ${teacher.token}` };
  const examStart = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
  const examEnd = new Date(Date.now() + 26 * 60 * 60_000).toISOString();
  const examResponse = await api.post("/api/v1/exams", { data: { title: `UI Stats ${Date.now()}`, start_time: examStart, end_time: examEnd, duration_minutes: 60, allow_view_result_after: true }, headers: teacherHeaders });
  expect(examResponse.status(), await examResponse.text()).toBe(201);
  const examId = (await examResponse.json()).id as string;
  const assignment = await api.post(`/api/v1/exams/${examId}/classes`, { data: { class_id: classId }, headers: teacherHeaders });
  expect(assignment.status(), await assignment.text()).toBeLessThan(300);
  const examProblem = await api.post(`/api/v1/exams/${examId}/problems`, { data: { problem_id: problemId, order_index: 1, max_score: 100 }, headers: teacherHeaders });
  expect(examProblem.status(), await examProblem.text()).toBeLessThan(300);
  await api.dispose();

  const studentPage = await browser.newPage();
  await uiLogin(studentPage, student.username, FINAL_PW);
  await expect(studentPage.getByTestId("current-user")).toContainText(student.username);
  await studentPage.goto("/student/progress");
  await expect(studentPage.getByText("Lịch sử bài nộp")).toBeVisible();
  await expect(studentPage.getByText("Đúng", { exact: true })).toBeVisible();
  await studentPage.getByRole("tab", { name: "Điểm luyện tập" }).click();
  await expect(studentPage.getByText("Tổng điểm luyện tập")).toBeVisible();
  await expect(studentPage.getByText("10", { exact: true })).toBeVisible();
  await studentPage.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => studentPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);

  const teacherPage = await browser.newPage();
  await uiLogin(teacherPage, teacher.username, FINAL_PW);
  await expect(teacherPage.getByTestId("current-user")).toContainText(teacher.username);
  await teacherPage.goto(`/teacher/classes/${classId}`);
  await teacherPage.getByRole("tab", { name: "Thống kê" }).click();
  await expect(teacherPage.getByText("Phân bố theo phần trăm điểm tối đa")).toBeVisible();
  await expect(teacherPage.getByText("Thời gian làm trung bình")).toBeVisible();
  const classStatsPanel = teacherPage.getByRole("tabpanel").filter({ hasText: "Phân bố theo phần trăm điểm tối đa" });
  await expect(classStatsPanel.getByText(student.username).last()).toBeVisible();
  await teacherPage.goto(`/teacher/exams/${examId}`);
  await expect(teacherPage.getByText("Thống kê kết quả")).toBeVisible();
  await expect(teacherPage.getByText("Phân bố theo phần trăm điểm tối đa")).toBeVisible();
  await expect(teacherPage.getByText("Thời gian làm trung bình")).toBeVisible();
  await teacherPage.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => teacherPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});
