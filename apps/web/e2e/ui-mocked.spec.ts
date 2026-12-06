import { expect, test } from "@playwright/test";

// Isolated UI smoke tests: all API responses below are synthetic and no server data is changed.
test("protected routes redirect an anonymous visitor to login", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});

test("login displays a server error without entering a session", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) => route.fulfill({ status: 401, json: { error_code: "INVALID_CREDENTIALS", message: "Thông tin đăng nhập không hợp lệ", request_id: "mock-request" } }));
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("invalid-user");
  await page.getByLabel("Mật khẩu").fill("invalid-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("error-alert")).toBeVisible();
  await expect(page.getByTestId("request-id")).toHaveText("mock-request");
  await expect(page).toHaveURL(/\/login$/);
});

test("student navigation and progress tabs work with synthetic API data", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "student-1", username: "student-demo", full_name: "Học sinh mẫu", role: "STUDENT", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/my/practice/problems")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    if (path.endsWith("/my/submissions")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    if (path.endsWith("/my/points")) return route.fulfill({ json: { total: 42, transactions: [] } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND", message: "Mock route not found" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("student-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Học sinh mẫu");
  await page.getByRole("link", { name: "Tiến độ", exact: true }).click();
  await expect(page.getByText("Bạn chưa nộp bài nào.")).toBeVisible();
  const history = page.getByRole("tab", { name: "Lịch sử bài nộp" });
  await history.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Điểm luyện tập" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("42", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await expect(page.getByRole("link", { name: "Bài tập", exact: true })).toBeVisible();
});

test("student exam reports loading failures and retries before allowing a start", async ({ page }) => {
  let examFails = true;
  let participationFails = true;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "student-1", username: "student-demo", full_name: "Học sinh mẫu", role: "STUDENT", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/my/exams/exam-1/participation")) return participationFails
      ? route.fulfill({ status: 503, json: { error_code: "UNAVAILABLE", request_id: "participation-error" } })
      : route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
    if (path.endsWith("/my/exams")) return examFails
      ? route.fulfill({ status: 503, json: { error_code: "UNAVAILABLE", request_id: "exam-error" } })
      : route.fulfill({ json: { items: [{ id: "exam-1", title: "Kỳ thi mẫu", status: "ONGOING", start_time: "2026-11-27T00:00:00Z", end_time: "2026-12-01T00:00:00Z" }], total: 1, page: 1, size: 20 } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("student-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Học sinh mẫu");
  await page.goto("/student/exams/exam-1");
  await expect(page.getByTestId("request-id")).toHaveText("exam-error", { timeout: 15000 });
  await expect(page.getByText("Kỳ thi không tồn tại hoặc không còn được cấp cho tài khoản.")).toHaveCount(0);
  examFails = false;
  await page.getByRole("button", { name: "Thử tải lại kỳ thi" }).click();
  await expect(page.getByText("Kỳ thi mẫu")).toBeVisible();
  await expect(page.getByTestId("request-id")).toHaveText("participation-error");
  await expect(page.getByRole("button", { name: "Bắt đầu kỳ thi" })).toHaveCount(0);
  participationFails = false;
  await page.getByRole("button", { name: "Thử tải lại kỳ thi" }).click();
  await expect(page.getByRole("button", { name: "Bắt đầu kỳ thi" })).toBeEnabled();
  await expect(page.getByTestId("error-alert")).toHaveCount(0);
});

test("student submission details respect result and hidden testcase visibility", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "student-1", username: "student-demo", full_name: "Học sinh mẫu", role: "STUDENT", force_password_change: false, avatar_data: null } });
    const base = { problem_id: "problem-1", status: "COMPLETED", created_at: "2026-11-27T00:00:00Z", verdict: "WRONG_ANSWER", score: 50 };
    if (path.endsWith("/my/submissions/visible")) return route.fulfill({ json: { ...base, id: "visible", exam_id: null, result_visible: true, judge_result: { passed_count: 1, total_count: 2, testcases: [
      { order_index: 1, is_sample: true, verdict: "ACCEPTED", input: "1 2", expected_output: "3", stdout: "3" },
      { order_index: 2, is_sample: false, verdict: "WRONG_ANSWER", input: "SECRET_INPUT", expected_output: "SECRET_EXPECTED", stdout: "SECRET_OUTPUT" },
    ] } } });
    if (path.endsWith("/my/submissions/hidden")) return route.fulfill({ json: { ...base, id: "hidden", exam_id: "exam-1", result_visible: false, judge_result: { compile_error_message: "SECRET_RESULT", testcases: [{ is_sample: true, input: "SECRET_SAMPLE" }] } } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("student-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Học sinh mẫu");
  await page.goto("/student/progress/submissions/visible");
  await expect(page.getByText("Đạt 1/2 bộ kiểm thử.")).toBeVisible();
  await expect(page.getByText("Bộ kiểm thử mẫu #1")).toBeVisible();
  await expect(page.getByText("1 2", { exact: true })).toBeVisible();
  await expect(page.getByText("Ẩn #2")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("SECRET_");
  await expect(page.getByRole("link", { name: "Mở đề bài" })).toHaveAttribute("href", "/practice/problems/problem-1");
  await page.goto("/student/progress/submissions/hidden");
  await expect(page.getByText("Kết quả đang ẩn theo cấu hình kỳ thi.")).toBeVisible();
  await expect(page.getByText("Kết quả từng bộ kiểm thử")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("SECRET_");
  await expect(page.getByRole("link", { name: "Mở đề bài" })).toHaveAttribute("href", "/student/exams/exam-1/problems/problem-1");
});

test("student can retry starting a practice session after an API error", async ({ page }) => {
  let attempts = 0;
  let startedWith: unknown = null;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "student-1", username: "student-demo", full_name: "Học sinh mẫu", role: "STUDENT", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/problems/problem-1/samples")) return route.fulfill({ json: { items: [{ order_index: 1, input_data: "1 2", expected_output: "3" }] } });
    if (path.endsWith("/coding-sessions/session-1/trace-state")) return route.fulfill({ json: { highest_contiguous_sequence: 0, next_expected_sequence: 1, checkpoint_interval_seconds: 60 } });
    if (path.endsWith("/coding-sessions/session-1/trace-events/batch")) return route.fulfill({ json: { accepted_count: 1, state: { highest_contiguous_sequence: 1, next_expected_sequence: 2 } } });
    if (path.endsWith("/problems/problem-1")) return route.fulfill({ json: { id: "problem-1", title: "Tổng hai số", description: "Tính tổng hai số nguyên.", time_limit_ms: 1000, memory_limit_mb: 256, supported_languages: ["PYTHON3", "CPP17"] } });
    if (path.endsWith("/my/practice/sessions")) {
      if (route.request().method() === "GET") return route.fulfill({ json: { items: [], total: 0, page: 1, size: 100 } });
      attempts += 1;
      startedWith = route.request().postDataJSON();
      if (attempts === 1) return route.fulfill({ status: 503, json: { error_code: "UNAVAILABLE", message: "Tạm thời không thể bắt đầu", request_id: "practice-retry" } });
      return route.fulfill({ status: 201, json: { id: "session-1", problem_id: "problem-1", language: "CPP17", status: "ACTIVE" } });
    }
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("student-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Học sinh mẫu");
  await page.goto("/practice/problems/problem-1");
  await expect(page.getByTestId("start-session")).toBeVisible();
  await expect(page.getByTestId("problem-statement")).toHaveCount(0);
  await page.getByLabel("Chọn ngôn ngữ").selectOption("CPP17");
  await page.getByTestId("start-session").click();
  await expect(page.getByTestId("request-id")).toHaveText("practice-retry");
  await expect(page.getByTestId("start-session")).toBeEnabled();
  await page.getByTestId("start-session").click();
  await expect(page.getByTestId("problem-statement")).toHaveText("Tính tổng hai số nguyên.");
  await expect(page.getByText("1 2", { exact: true })).toBeVisible();
  expect(attempts).toBe(2);
  expect(startedWith).toEqual({ problem_id: "problem-1", language: "CPP17" });
});

test("teacher exam form and searchable picker work with synthetic API data", async ({ page }) => {
  const calls: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "teacher-1", username: "teacher-demo", full_name: "Giáo viên mẫu", role: "TEACHER", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/exams/demo-exam")) return route.fulfill({ json: { id: "demo-exam", title: "Kỳ thi mẫu", status: "DRAFT", description: "", start_time: "2026-12-01T02:00:00Z", end_time: "2026-12-01T04:00:00Z", duration_minutes: 60, allow_view_result_after: false } });
    if (path.endsWith("/exams/demo-exam/classes") || path.endsWith("/exams/demo-exam/problems")) return route.fulfill({ json: [] });
    if (path.endsWith("/exams/demo-exam/observation")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    if (path.endsWith("/exams/demo-exam/statistics")) return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
    if (path.endsWith("/classes")) return route.fulfill({ json: { items: [{ id: "class-1", name: "Lớp mẫu", academic_year: "2026" }], total: 1, page: 1, size: 100 } });
    if (path.endsWith("/problems")) {
      calls.push(url.searchParams.get("search") ?? "");
      return route.fulfill({ json: { items: [{ id: "problem-1", title: "Tổng hai số" }], total: 1, page: 1, size: 20 } });
    }
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("teacher-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Giáo viên mẫu");
  await page.goto("/teacher/exams/demo-exam");
  await expect(page.getByLabel("Tên kỳ thi")).toHaveValue("Kỳ thi mẫu");
  await page.getByLabel("Chọn lớp").selectOption("class-1");
  await expect(page.getByRole("button", { name: "Gắn lớp" })).toBeEnabled();
  await page.getByLabel("Tìm đề theo tên").fill("tổng");
  await expect.poll(() => calls.includes("tổng")).toBe(true);
  await page.getByRole("combobox", { name: "Đề bài", exact: true }).selectOption("problem-1");
  await expect(page.getByRole("button", { name: "Thêm đề" })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("all admin tabs render on desktop and mobile with synthetic empty data", async ({ page }) => {
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "admin-1", username: "admin-demo", full_name: "Quản trị mẫu", role: "ADMIN", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/admin/dashboard/summary")) return route.fulfill({ json: { total_users: 1, users_by_role: { ADMIN: 1 }, total_classes: 0, total_exams: 0, recent_audit_count: 0 } });
    if (path.endsWith("/admin/settings")) return route.fulfill({ json: { retention_days: 90, idle_threshold_minutes: 10 } });
    if (path.endsWith("/admin/statistics")) return route.fulfill({ json: { total: 0, classes: [], exams: [], summary: { entity_count: 0, student_scope_count: 0, session_count: 0, submission_count: 0, judged_submission_count: 0, accepted_ratio: null } } });
    if (path.includes("/admin/")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("admin-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Quản trị mẫu");
  const tabs = [["overview", "Tổng quan", "Nhật ký gần đây"], ["users", "Tài khoản", "Chưa có tài khoản."], ["classes", "Lớp học", "Chưa có lớp học."], ["exams", "Kỳ thi", "Chưa có kỳ thi."], ["statistics", "Thống kê", "Chưa có dữ liệu phù hợp với bộ lọc."], ["observation", "Quan sát", "Chưa có phiên học phù hợp."], ["audit", "Nhật ký", "Chưa có thao tác nào."], ["settings", "Cấu hình", "Số ngày lưu trace"]] as const;
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const [tab, label, ready] of tabs) {
      await page.goto(`/admin?tab=${tab}`);
      await expect(page.getByRole("tab", { name: label, exact: true })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toBeVisible();
      await expect(page.getByRole("tabpanel").getByText(ready, { exact: true })).toBeVisible();
      await expect(page.getByTestId("error-alert")).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    }
  }
});

test("admin observation filters and account form work with synthetic API data", async ({ page }) => {
  const requests: string[] = [];
  let createdUser: Record<string, unknown> | null = null;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "admin-1", username: "admin-demo", full_name: "Quản trị mẫu", role: "ADMIN", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/admin/dashboard/summary")) return route.fulfill({ json: { total_users: 1, users_by_role: { ADMIN: 1 }, total_classes: 0, total_exams: 0, recent_audit_count: 0 } });
    if (path.endsWith("/admin/classes")) return route.fulfill({ json: { items: [{ id: "class-1", name: "Lớp mẫu", academic_year: "2026", owner_full_name: "Giáo viên mẫu" }], total: 1, page: 1, size: 20 } });
    if (path.endsWith("/admin/users") && route.request().method() === "POST") {
      createdUser = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, json: { id: "fake-user", ...createdUser } });
    }
    if (path.endsWith("/admin/users")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    if (path.endsWith("/admin/observation/sessions") || path.endsWith("/admin/observation/signals")) {
      requests.push(url.search);
      return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    }
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("admin-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Quản trị mẫu");
  await page.goto("/admin?tab=users");
  await page.getByLabel("Vai trò", { exact: true }).selectOption("TEACHER");
  await page.getByLabel("Tên đăng nhập").fill("teacher-synthetic");
  await page.getByLabel("Email").fill("teacher-synthetic@example.org");
  await page.getByLabel("Họ tên").fill("Giáo viên giả lập");
  await page.getByLabel("Mật khẩu tạm").fill("synthetic-password");
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect.poll(() => createdUser).toMatchObject({ username: "teacher-synthetic", role: "TEACHER" });
  await expect(page.getByRole("status").filter({ hasText: "Tài khoản đã tạo" })).toBeVisible();
  await page.goto("/admin?tab=observation");
  await page.getByLabel("Lọc theo lớp").selectOption("class-1");
  await page.getByLabel("Loại dữ liệu").selectOption("signals");
  await page.getByLabel("Loại tín hiệu").selectOption("IDLE_DETECTED");
  await expect.poll(() => requests.some((query) => query.includes("signal_type=IDLE_DETECTED") && query.includes("class_id=class-1"))).toBe(true);
  await expect(page.getByText("Chưa có tín hiệu phù hợp.")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test("teacher problem form validates and sends a normalized draft", async ({ page }) => {
  let created: Record<string, unknown> | null = null;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "teacher-1", username: "teacher-demo", full_name: "Giáo viên mẫu", role: "TEACHER", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/classes")) return route.fulfill({ json: { items: [], total: 0, page: 1, size: 20 } });
    if (path.endsWith("/problems") && route.request().method() === "POST") {
      created = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ status: 201, json: { id: "problem-1", ...created, updated_at: "2026-11-27T00:00:00Z" } });
    }
    if (path.endsWith("/problems/problem-1")) return route.fulfill({ json: { id: "problem-1", title: "Bài mẫu", description: "Đề mẫu", constraints: null, input_format: null, output_format: null, difficulty: null, visibility: "PRIVATE", time_limit_ms: 1000, memory_limit_mb: 256, supported_languages: ["PYTHON3"], updated_at: "2026-11-27T00:00:00Z" } });
    if (path.includes("/problems/problem-1/")) return route.fulfill({ json: { items: [], total: 0 } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("teacher-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Giáo viên mẫu");
  await page.goto("/teacher/problems/new");
  await page.getByLabel("Tên bài").fill("  Bài mẫu  ");
  await page.getByLabel("Nội dung đề").fill("  Đề mẫu  ");
  await page.getByLabel("C++17").uncheck();
  await page.getByTestId("save-problem").click();
  await expect.poll(() => created).toMatchObject({ title: "Bài mẫu", description: "Đề mẫu", supported_languages: ["PYTHON3"] });
  await expect(page).toHaveURL(/\/teacher\/problems\/problem-1$/);
  await expect(page.getByRole("tab", { name: "Testcase" })).toBeVisible();
});

test("admin role changes require confirmation and update the selected account", async ({ page }) => {
  let role = "STUDENT";
  let updates = 0;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "admin-1", username: "admin-demo", full_name: "Quản trị mẫu", role: "ADMIN", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/admin/dashboard/summary")) return route.fulfill({ json: { total_users: 2, users_by_role: { ADMIN: 1, STUDENT: 1 }, total_classes: 0, total_exams: 0, recent_audit_count: 0 } });
    if (path.endsWith("/admin/users/user-1") && route.request().method() === "PATCH") {
      updates += 1;
      role = (route.request().postDataJSON() as { role: string }).role;
      return route.fulfill({ json: { id: "user-1", username: "student-demo", role, status: "ACTIVE" } });
    }
    if (path.endsWith("/admin/users")) return route.fulfill({ json: { items: [{ id: "user-1", username: "student-demo", full_name: "Học sinh mẫu", email: "student@example.org", role, status: "ACTIVE" }], total: 1, page: 1, size: 20 } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("admin-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Quản trị mẫu");
  await page.goto("/admin?tab=users");
  const picker = page.getByLabel("Vai trò của student-demo");
  await expect(picker).toHaveValue("STUDENT");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await picker.selectOption("TEACHER");
  await expect(picker).toHaveValue("STUDENT");
  expect(updates).toBe(0);
  page.once("dialog", (dialog) => void dialog.accept());
  await picker.selectOption("TEACHER");
  await expect.poll(() => updates).toBe(1);
  await expect(picker).toHaveValue("TEACHER");
});

test("admin retention requires a reason before sending a change", async ({ page }) => {
  let holdRequest: Record<string, unknown> | null = null;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "admin-1", username: "admin-demo", full_name: "Quản trị mẫu", role: "ADMIN", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/admin/dashboard/summary")) return route.fulfill({ json: { total_users: 1, users_by_role: { ADMIN: 1 }, total_classes: 0, total_exams: 1, recent_audit_count: 0 } });
    if (path.endsWith("/admin/exams/exam-1/retention-hold")) {
      holdRequest = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: { id: "exam-1", retention_hold: true } });
    }
    if (path.endsWith("/admin/exams")) return route.fulfill({ json: { items: [{ id: "exam-1", title: "Kỳ thi mẫu", start_time: "2026-12-01T02:00:00Z", status: "DRAFT", retention_hold: false }], total: 1, page: 1, size: 20 } });
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("admin-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Quản trị mẫu");
  await page.goto("/admin?tab=exams");
  await page.getByRole("button", { name: "Giữ dữ liệu" }).click();
  await expect(page.getByRole("button", { name: "Xác nhận" })).toBeDisabled();
  await page.getByLabel("Lý do thực hiện").fill("  Kiểm thử lưu trữ  ");
  await page.getByRole("button", { name: "Xác nhận" }).click();
  await expect.poll(() => holdRequest).toMatchObject({ hold: true, reason: "Kiểm thử lưu trữ" });
  await expect(page.getByText("Đã cập nhật trạng thái giữ dữ liệu.")).toBeVisible();
});

test("teacher adds a sample and publishes or withdraws a problem using mocked API", async ({ page }) => {
  let cases: Array<Record<string, unknown>> = [];
  let publications: Array<Record<string, unknown>> = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith("/auth/login") || path.endsWith("/auth/refresh")) return route.fulfill({ json: { access_token: "fake-access", refresh_token: "fake-refresh" } });
    if (path.endsWith("/auth/me")) return route.fulfill({ json: { id: "teacher-1", username: "teacher-demo", full_name: "Giáo viên mẫu", role: "TEACHER", force_password_change: false, avatar_data: null } });
    if (path.endsWith("/classes")) return route.fulfill({ json: { items: [{ id: "class-1", name: "Lớp mẫu", academic_year: "2026" }], total: 1, page: 1, size: 20 } });
    if (path.endsWith("/problems/problem-1")) return route.fulfill({ json: { id: "problem-1", title: "Bài mẫu", description: "Đề mẫu", constraints: null, input_format: null, output_format: null, difficulty: null, visibility: "CLASS", time_limit_ms: 1000, memory_limit_mb: 256, supported_languages: ["PYTHON3"], updated_at: "2026-11-27T00:00:00Z" } });
    if (path.endsWith("/problems/problem-1/test-cases")) {
      if (method === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        cases = [{ id: "case-1", order_index: 1, ...body }];
        return route.fulfill({ status: 201, json: cases[0] });
      }
      return route.fulfill({ json: { items: cases, total: cases.length } });
    }
    if (path.endsWith("/problems/problem-1/publications")) return route.fulfill({ json: { items: publications, total: publications.length } });
    if (path.endsWith("/problems/problem-1/publish") && method === "POST") {
      publications = [{ id: "publication-1", class_id: "class-1", created_at: "2026-11-27T00:00:00Z" }];
      return route.fulfill({ status: 201, json: publications[0] });
    }
    if (path.endsWith("/problems/problem-1/publish/class-1") && method === "DELETE") {
      publications = [];
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 404, json: { error_code: "NOT_FOUND" } });
  });
  await page.goto("/login");
  await page.getByLabel("Tên đăng nhập").fill("teacher-demo");
  await page.getByLabel("Mật khẩu").fill("synthetic-password");
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByTestId("current-user")).toHaveText("Giáo viên mẫu");
  await page.goto("/teacher/problems/problem-1");
  await page.getByRole("tab", { name: "Testcase" }).click();
  await page.getByRole("tabpanel", { name: "Testcase" }).getByLabel("Dữ liệu vào").fill("1 2");
  await page.getByRole("tabpanel", { name: "Testcase" }).getByLabel("Kết quả mong đợi").fill("3");
  await page.getByLabel("Hiển thị làm ví dụ").check();
  await page.getByRole("button", { name: "Thêm testcase" }).click();
  await expect(page.getByTestId("test-case-item")).toContainText("Ví dụ");
  expect(cases[0]).toMatchObject({ input_data: "1 2", expected_output: "3", is_sample: true });
  await page.getByRole("tab", { name: "Phát hành" }).click();
  await page.getByLabel("Tìm lớp").fill("Lớp mẫu");
  await page.getByLabel("Chọn lớp").selectOption("class-1");
  await page.getByRole("button", { name: "Phát hành", exact: true }).click();
  await expect(page.getByTestId("publication-table")).toContainText("Lớp mẫu");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Thu hồi" }).click();
  await expect(page.getByTestId("publication-table")).toHaveCount(0);
  expect(publications).toHaveLength(0);
});
