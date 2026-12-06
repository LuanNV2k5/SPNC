import { expect, test } from "@playwright/test";
import { FINAL_PW, adminToken, createUser, uiLogin } from "./helpers";

for (const status of [503, 429, 0]) test(`teacher can retry session restoration after refresh failure ${status || "network"}`, async ({ page }) => {
  const teacher = await createUser(await adminToken(), "TEACHER", true);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto("/teacher/classes");
  let blocked = 0;
  await page.route("**/api/v1/auth/refresh", async (route) => {
    blocked++;
    if (status === 0) await route.abort("internetdisconnected");
    else await route.fulfill({ status, json: { error_code: "UNAVAILABLE", message: "Temporarily unavailable" } });
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chưa thể khôi phục phiên đăng nhập" })).toBeVisible();
  await expect(page).toHaveURL(/\/teacher\/classes$/);
  expect(blocked).toBeGreaterThan(0);
  await page.unroute("**/api/v1/auth/refresh");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await expect(page).toHaveURL(/\/teacher\/classes$/);
  for (let i = 0; i < 5; i++) {
    await page.reload();
    await expect(page.getByTestId("current-user")).toContainText(teacher.username);
    await expect(page).toHaveURL(/\/teacher\/classes$/);
  }
});

test("teacher can retry when profile loading fails after refresh", async ({ page }) => {
  const teacher = await createUser(await adminToken(), "TEACHER", true);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto("/teacher/classes");
  await page.route("**/api/v1/auth/me", (route) => route.fulfill({ status: 503, json: { error_code: "UNAVAILABLE" } }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Chưa thể khôi phục phiên đăng nhập" })).toBeVisible();
  await expect(page).toHaveURL(/\/teacher\/classes$/);
  await page.unroute("**/api/v1/auth/me");
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
});

test("invalid refresh still returns the teacher to login", async ({ page }) => {
  const teacher = await createUser(await adminToken(), "TEACHER", true);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto("/teacher/classes");
  await page.route("**/api/v1/auth/refresh", (route) => route.fulfill({ status: 401, json: { error_code: "INVALID_TOKEN" } }));
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
});

test("teacher remains signed in across repeated reloads with live connection", async ({ page }) => {
  test.setTimeout(120000);
  const teacher = await createUser(await adminToken(), "TEACHER", true);
  await uiLogin(page, teacher.username, FINAL_PW);
  await expect(page.getByTestId("current-user")).toContainText(teacher.username);
  await page.goto("/teacher/classes");
  for (let i = 0; i < 20; i++) {
    await page.reload();
    await expect(page.getByTestId("current-user")).toContainText(teacher.username);
    await expect(page).toHaveURL(/\/teacher\/classes$/);
  }
});
