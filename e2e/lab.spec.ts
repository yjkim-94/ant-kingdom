import { expect, test } from "@playwright/test";

test("실험실이 오류 없이 켜지고 개미가 움직이며 굴이 파인다", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/lab.html");
  const canvas = page.locator("canvas");
  await expect(page.getByText("개미 100")).toBeVisible({ timeout: 20_000 });

  const first = await canvas.screenshot();
  await page.waitForTimeout(500);
  expect(first.equals(await canvas.screenshot())).toBe(false);

  await page.getByRole("button", { name: "500", exact: true }).tap();
  await expect(page.getByText("개미 500")).toBeVisible();
  await page.getByRole("button", { name: "파츠" }).tap();

  // 통로 가장자리가 어디든 걸리도록 화면을 훑어 누른다.
  const box = (await canvas.boundingBox())!;
  for (let x = 0.2; x < 0.8; x += 0.05) await page.touchscreen.tap(box.x + box.width * x, box.y + box.height * 0.45);
  await expect(page.getByText(/굴 갱신/)).toBeVisible();
  expect(errors).toEqual([]);
});
