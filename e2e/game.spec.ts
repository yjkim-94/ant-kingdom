import { expect, type Page, test } from "@playwright/test";

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

const frame = async (page: Page) => (await page.locator(".frame").boundingBox())!;
const center = async (page: Page) => {
  const b = (await page.locator(".stage canvas").boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const explored = async (page: Page) => Number((await page.locator("header b").innerText()).replace(/[^\d.]/g, ""));

/** 미니맵의 시작 방 표시로 화면 속 위치를 구해 양옆으로 파 나간다. */
async function digSideways(page: Page) {
  const view = (await page.locator(".stage canvas").boundingBox())!;
  const f = await frame(page);
  const dot = (await page.locator(".map i").boundingBox())!;
  const x = view.x + ((dot.x + dot.width / 2 - f.x) / f.width) * view.width;
  const y = view.y + ((dot.y + dot.height / 2 - f.y) / f.height) * view.height;
  const cell = 844 / Math.max(30, Math.min(58, 844 / 15));
  for (const side of [1, -1]) for (let k = 3; k < 13; k++) await page.touchscreen.tap(x + side * k * cell, y);
}
async function touch(page: Page, from: [number, number][], to: [number, number][]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", pts: [number, number][]) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await send("touchStart", from);
  for (let s = 1; s <= 8; s++)
    await send("touchMove", from.map(([x, y], i) => [x + ((to[i]![0] - x) * s) / 8, y + ((to[i]![1] - y) * s) / 8]));
  await send("touchEnd", []);
}

test("한 손가락으로 옮기고, 두 손가락으로 확대하고, 미니맵으로 이동한다", async ({ page }) => {
  const c = await center(page);
  const start = await frame(page);
  await touch(page, [[c.x, c.y]], [[c.x - 150, c.y]]);
  const moved = await frame(page);
  expect(moved.x).toBeGreaterThan(start.x + 5);
  expect(moved.width).toBeCloseTo(start.width, 0);

  await touch(page, [[c.x - 40, c.y], [c.x + 40, c.y]], [[c.x - 120, c.y], [c.x + 120, c.y]]);
  const zoomed = await frame(page);
  expect(zoomed.width).toBeLessThan(moved.width * 0.5);

  const map = (await page.locator(".map").boundingBox())!;
  await page.touchscreen.tap(map.x + map.width * 0.3, map.y + map.height * 0.7);
  const jumped = await frame(page);
  expect(jumped.x + jumped.width / 2).toBeCloseTo(map.x + map.width * 0.3, 0);
  expect(jumped.y + jumped.height / 2).toBeCloseTo(map.y + map.height * 0.7, 0);

  await page.getByRole("button", { name: "화면 축소" }).tap();
  expect((await frame(page)).width).toBeGreaterThan(jumped.width);
});

test("굴을 파면 안개가 걷히고, 새로고침해도 유지된다", async ({ page }) => {
  const before = await explored(page);
  await digSideways(page);
  await expect.poll(() => explored(page)).toBeGreaterThan(before);
  const seed = await page.getByText(/땅 번호/).innerText();
  await page.waitForTimeout(2500); // 굴착과 저장이 모두 끝날 때까지
  const after = await explored(page);
  await page.reload();
  await expect(page.getByText(seed)).toBeVisible();
  expect(await explored(page)).toBe(after);
});

test("저장본이 손상되면 덮어쓰지 않고 알린다", async ({ page }) => {
  await expect(page.getByText("저장됨")).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open("ant-kingdom");
        r.onsuccess = () => {
          const tx = r.result.transaction("saves", "readwrite");
          tx.objectStore("saves").put({ version: 999 }, "current");
          tx.oncomplete = () => {
            r.result.close();
            resolve();
          };
        };
      }),
  );
  await page.reload();
  await expect(page.getByText("저장한 왕국을 불러오지 못했습니다")).toBeVisible();
  await page.waitForTimeout(2000);
  await page.reload();
  await expect(page.getByText("저장한 왕국을 불러오지 못했습니다")).toBeVisible();
  await page.getByRole("button", { name: "새 땅에서 시작" }).tap();
  await expect(page.getByText("저장됨")).toBeVisible();
});
