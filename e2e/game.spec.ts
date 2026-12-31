import { expect, type Page, test } from "@playwright/test";

test.setTimeout(100_000);

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  // 땅에 따라 걸리는 시간이 다르므로 시드를 고정한다.
  await page.addInitScript(() => {
    crypto.getRandomValues = <T extends ArrayBufferView | null>(a: T) => {
      if (a instanceof Uint32Array) a[0] = 2024;
      return a;
    };
  });
  await page.goto("/");
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
});
test.afterEach(() => expect(errors).toEqual([]));

const frame = async (page: Page) => (await page.locator(".frame").boundingBox())!;
const center = async (page: Page) => {
  const b = (await page.locator(".stage canvas").boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const explored = async (page: Page) => Number((await page.locator(".explored").innerText()).replace(/[^\d.]/g, ""));
const soil = async (page: Page) => Number((await page.getByText(/^흙 \d/).innerText()).replace(/\D/g, ""));
const CELL = 844 / Math.max(30, Math.min(58, 844 / 15));

/** 미니맵의 시작 방 표시로 구한 화면 속 위치 */
async function nest(page: Page) {
  const view = (await page.locator(".stage canvas").boundingBox())!;
  const f = await frame(page);
  const dot = (await page.locator(".map i").boundingBox())!;
  return {
    x: view.x + ((dot.x + dot.width / 2 - f.x) / f.width) * view.width,
    y: view.y + ((dot.y + dot.height / 2 - f.y) / f.height) * view.height,
  };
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

test("여왕이 일꾼을 낳고, 일꾼이 입구를 뚫어 땅을 밝히며, 새로고침해도 이어진다", async ({ page }) => {
  const before = await explored(page);
  await page.getByRole("button", { name: "4배속" }).tap();
  await expect.poll(() => soil(page), { timeout: 70_000 }).toBeGreaterThan(0);
  await expect.poll(() => explored(page), { timeout: 40_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(5500); // 다음 자동 저장까지
  await page.reload();
  await expect(page.locator(".frame")).toBeVisible();
  expect(await soil(page)).toBeGreaterThan(0);
});

test("굴 파기로 칠하면 개미가 그곳을 판다", async ({ page }) => {
  await page.getByRole("button", { name: "굴 파기" }).tap();
  const home = await nest(page);
  const start = await frame(page);
  await touch(page, [[home.x + 3 * CELL, home.y + CELL]], [[home.x + 7 * CELL, home.y + CELL]]);
  expect((await frame(page)).x).toBeCloseTo(start.x, 0); // 칠하는 동안 화면은 움직이지 않는다
  // 화면 속 색이 아니라 저장된 상태로 확인한다.
  const marked = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const r = indexedDB.open("ant-kingdom");
          r.onsuccess = () => {
            const get = r.result.transaction("saves").objectStore("saves").get("current");
            get.onsuccess = () => {
              r.result.close();
              const { colony, world } = get.result;
              const row = (world.start.y + 1) * world.width + world.start.x;
              let n = 0;
              for (let dx = 4; dx <= 7; dx++) n += colony.marks[row + dx] || world.layers.dug[row + dx] ? 1 : 0;
              resolve(n);
            };
          };
        }),
    );
  await expect.poll(marked, { timeout: 12_000 }).toBeGreaterThan(2);
});

test("개미를 누르면 하는 일과 목적지가 보인다", async ({ page }) => {
  await page.getByRole("button", { name: "4배속" }).tap();
  await expect(page.locator("header b")).toHaveText(/개미 [3-9]\//, { timeout: 60_000 });
  await page.getByRole("button", { name: "일시정지" }).tap();
  const home = await nest(page);
  // 시작 방 안을 훑어 누르면 쉬거나 일하는 개미가 걸린다.
  for (let k = 0; k < 15 && !(await page.locator(".panel").isVisible()); k++) {
    await page.touchscreen.tap(home.x + ((k % 5) - 2) * CELL, home.y + (1 - Math.floor(k / 5) * 2) * CELL);
    await page.waitForTimeout(350);
  }
  const panel = page.locator(".panel");
  await expect(panel).toContainText(/일꾼 \d+번/);
  await expect(panel).toContainText("목적지");
  await panel.getByRole("button", { name: "닫기" }).tap();
  await expect(panel).toBeHidden();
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
  await page.waitForTimeout(5500);
  await page.reload();
  await expect(page.getByText("저장한 왕국을 불러오지 못했습니다")).toBeVisible();
  await page.getByRole("button", { name: "새 땅에서 시작" }).tap();
  await expect(page.getByText("저장됨")).toBeVisible();
});
