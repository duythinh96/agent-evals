import { test, expect } from "@playwright/test";
test("creates a local demo, previews without inference, runs mock and opens evidence", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Đánh giá bằng bằng chứng." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mở bộ test mẫu" }).click();
  await expect(
    page.getByText("csv-summary", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đánh giá skill" }).click();
  await page.getByRole("button", { name: "Xem kế hoạch chạy" }).click();
  await expect(page.getByText("3 trial", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Bắt đầu chạy" }).click();
  await expect(page.getByText("Hoàn tất", { exact: true }).first()).toBeVisible(
    { timeout: 20000 },
  );
  await page.getByRole("button", { name: "Trace & evidence" }).click();
  await expect(
    page.getByText("Synthetic CSV simulator", { exact: false }).first(),
  ).toBeVisible();
});
test("validates profile inputs and keeps keys off persistent browser storage", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Providers", exact: true }).click();
  await page.getByRole("button", { name: "Thêm provider" }).first().click();
  await page.getByLabel("Tên profile").fill("Browser test");
  await page.getByLabel("Model ID").fill("fake-model");
  await page.getByLabel("API key").fill("test-ui-secret-12345");
  await page.getByLabel("Input / 1M tokens (USD)").fill("1");
  await page.getByLabel("Output / 1M tokens (USD)").fill("2");
  await page.getByRole("button", { name: "Lưu profile" }).click();
  await expect(page.getByText("Browser test", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      JSON.stringify({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }),
    ),
  ).not.toContain("test-ui-secret");
  await expect(page.locator("body")).not.toContainText("test-ui-secret");
});
