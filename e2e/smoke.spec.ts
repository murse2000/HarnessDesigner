import { expect, test } from "@playwright/test";

test("edits a harness, undoes and redoes, exports BOM, and persists language settings", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/Harness Designer/);
  await expect(page.getByRole("button", { name: "부품 추가" })).toBeVisible();
  await expect(page.getByText("빈 2D 도면")).toBeVisible();

  await page.getByRole("button", { name: "부품 추가" }).click();
  const dialog = page.getByRole("dialog", { name: "부품 추가" });
  await dialog.getByLabel("파트명").fill("E2E CONNECTOR");
  await dialog.getByLabel("핀 수").fill("4");
  await dialog.getByRole("button", { name: "추가" }).click();
  await expect(page.getByTestId("connector-J1")).toBeVisible();

  await page.getByTitle("실행 취소 (⌘/Ctrl+Z)").click();
  await expect(page.getByTestId("connector-J1")).toHaveCount(0);
  await page.getByTitle("다시 실행 (⌘/Ctrl+Shift+Z)").click();
  await expect(page.getByTestId("connector-J1")).toBeVisible();

  await page.getByRole("button", { name: "라벨" }).click();
  await expect(page.getByLabel("LABEL 주석")).toBeVisible();

  await page.getByRole("button", { name: "생산 출력" }).click();
  const production = page.getByRole("dialog", { name: "생산 출력" });
  const downloadPromise = page.waitForEvent("download");
  await production.getByRole("button", { name: /BOM CSV/ }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("PRJ-001-BOM.csv");

  const csvPath = await download.path();
  const fs = await import("node:fs/promises");
  const csv = await fs.readFile(csvPath, "utf8");
  expect(csv).toContain("E2E CONNECTOR");
  expect(csv).toContain("Connector");

  await page.getByRole("button", { name: "환경설정" }).click();
  const settings = page.getByRole("dialog", { name: "환경설정" });
  await settings.getByLabel("언어").selectOption("en");
  await settings.getByRole("button", { name: "적용" }).click();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Production Output" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "New project" })).toBeVisible();
});
