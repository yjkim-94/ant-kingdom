import { expect, type Page, test } from "@playwright/test";
import { encodeSave } from "../src/save/file";
import { toSave } from "../src/save/format";
import { Game } from "../src/sim/game";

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
});
test.afterEach(() => expect(errors).toEqual([]));

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const frame = async (page: Page) => (await page.locator(".frame").boundingBox())!;
const number = async (page: Page, label: string) => Number((await page.locator(`header [data-chip="${label}"]`).innerText()).match(/\d[\d.]*/)![0]);
const CELL = 844 / Math.max(30, Math.min(58, 844 / 15));

async function start(page: Page) {
  await button(page, "시작하기").tap();
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
}
/** 화면 없이 미리 키운 왕국을 저장 파일로 불러온다. */
async function startGrown(page: Page, minutes: number): Promise<Game> {
  const game = Game.create(2024);
  while (game.tick < minutes * 1200) game.step();
  const buffer = Buffer.from(encodeSave(toSave(game, Date.now())));
  await page.getByLabel("저장 파일", { exact: true }).setInputFiles({ name: "왕국.json", mimeType: "application/json", buffer });
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
  return game;
}
/** 칸의 화면 위치. 미니맵의 화면 범위 표시로 구한다. */
async function at(page: Page, cx: number, cy: number) {
  const view = (await page.locator(".stage canvas").boundingBox())!;
  const map = (await page.locator(".map").boundingBox())!;
  const f = await frame(page);
  return {
    x: view.x + ((map.x + (cx / 96) * map.width - f.x) / f.width) * view.width,
    y: view.y + ((map.y + (cy / 64) * map.height - f.y) / f.height) * view.height,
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
  await page.waitForTimeout(150); // 손을 떼자마자 누르면 브라우저가 그 누름을 버린다
}
/** 저장소의 값을 읽거나 바꾼다. */
const store = (page: Page, edits: Record<string, unknown> = {}) =>
  page.evaluate(
    (edits) =>
      new Promise<Record<string, { savedAt?: number; version?: number } | undefined>>((resolve) => {
        const r = indexedDB.open("ant-kingdom");
        r.onsuccess = () => {
          const out: Record<string, never> = {};
          const tx = r.result.transaction("saves", "readwrite");
          const s = tx.objectStore("saves");
          for (const [k, change] of Object.entries(edits)) {
            const g = s.get(k);
            g.onsuccess = () => s.put({ ...g.result, ...(change as object) }, k);
          }
          for (const k of ["current", "previous", "broken"]) {
            const g = s.get(k);
            g.onsuccess = () => Object.assign(out, { [k]: g.result && { savedAt: g.result.savedAt, version: g.result.version } });
          }
          tx.oncomplete = () => {
            r.result.close();
            resolve(out);
          };
        };
      }),
    edits,
  );

test("한 손가락으로 옮기고, 두 손가락으로 확대하고, 미니맵으로 이동한다", async ({ page }) => {
  await start(page);
  const view = (await page.locator(".stage canvas").boundingBox())!;
  const c = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
  const first = await frame(page);
  await touch(page, [[c.x, c.y]], [[c.x - 150, c.y]]);
  const moved = await frame(page);
  expect(moved.x).toBeGreaterThan(first.x + 5);
  expect(moved.width).toBeCloseTo(first.width, 0);

  await touch(page, [[c.x - 40, c.y], [c.x + 40, c.y]], [[c.x - 120, c.y], [c.x + 120, c.y]]);
  const zoomed = await frame(page);
  expect(zoomed.width).toBeLessThan(moved.width * 0.5);

  const map = (await page.locator(".map").boundingBox())!;
  await page.touchscreen.tap(map.x + map.width * 0.3, map.y + map.height * 0.7);
  const jumped = await frame(page);
  expect(jumped.x + jumped.width / 2).toBeCloseTo(map.x + map.width * 0.3, 0);
  expect(jumped.y + jumped.height / 2).toBeCloseTo(map.y + map.height * 0.7, 0);

  await button(page, "화면 축소").tap();
  expect((await frame(page)).width).toBeGreaterThan(jumped.width);
});

test("여왕이 일꾼을 낳고, 일꾼이 입구를 뚫어 땅을 밝히며, 새로고침해도 이어진다", async ({ page }) => {
  await start(page);
  const before = await number(page, "탐험");
  await button(page, "4배속").tap();
  await expect.poll(() => number(page, "흙"), { timeout: 70_000 }).toBeGreaterThan(0);
  await expect.poll(() => number(page, "탐험"), { timeout: 40_000 }).toBeGreaterThan(before);
  await page.waitForTimeout(5500); // 다음 자동 저장까지
  await page.reload();
  await expect(page.locator(".frame")).toBeVisible();
  expect(await number(page, "흙")).toBeGreaterThan(0);
});

test("굴 파기로 칠해도 화면이 움직이지 않고, 개미를 누르면 하는 일이 보인다", async ({ page }) => {
  const game = await startGrown(page, 4);
  const { start: home } = game.world;
  await button(page, "일시정지").tap();
  await button(page, "굴 파기").tap();
  const before = await frame(page);
  const a = await at(page, home.x - 6, home.y + 1);
  await touch(page, [[a.x, a.y]], [[a.x - 5 * CELL, a.y]]);
  expect((await frame(page)).x).toBeCloseTo(before.x, 0);

  await button(page, "보기").tap();
  const panel = page.getByLabel("개미 상세정보");
  for (let k = 0; k < 36 && !(await panel.isVisible()); k++) {
    const p = await at(page, home.x + (k % 6) * 1.2 - 2.5, home.y + 2 - Math.floor(k / 6) * 0.8);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(120);
  }
  await expect(panel).toContainText("지금");
  await expect(panel).toContainText("목적지");
  await panel.getByRole("button", { name: "닫기" }).tap();
  await expect(panel).toBeHidden();
});

test("방을 짓고, 방 정보에서 넓히고, 정책을 바꾼다", async ({ page }) => {
  const game = await startGrown(page, 14);
  const { colony, world } = game;
  await button(page, "일시정지").tap();
  let spot = { x: 0, y: 0 };
  for (let y = 14; y < 50 && !spot.x; y++) for (let x = 10; x < 86 && !spot.x; x++) if (!colony.blueprint("rest", x, y).problem) spot = { x, y };
  const soil = await number(page, "흙");

  const map = (await page.locator(".map").boundingBox())!;
  const look = (x: number, y: number) => page.touchscreen.tap(map.x + (x / 96) * map.width, map.y + (y / 64) * map.height);
  await look(spot.x, spot.y);
  await button(page, "방 짓기").tap();
  await button(page, "휴게실").tap();
  const p = await at(page, spot.x + 0.5, spot.y + 0.5);
  await page.touchscreen.tap(p.x, p.y);
  await button(page, "여기에 짓기").tap();
  await expect.poll(() => number(page, "흙")).toBe(soil - 50);

  await button(page, "보기").tap();
  const room = colony.rooms.done.find((r) => r.kind === "storage")!;
  await look(room.x, room.y - 7); // 이름표가 위쪽 목표 카드에 가리지 않게 조금 위를 본다
  const label = await at(page, room.x + 0.5, room.y - room.h - 0.8);
  await page.touchscreen.tap(label.x, label.y);
  const panel = page.getByLabel("방 상세정보");
  await expect(panel).toContainText("저장실 1단계");
  await panel.getByRole("button", { name: /넓히기/ }).tap();
  await expect(panel).toContainText("넓히는 중");
  await expect.poll(() => number(page, "흙")).toBe(soil - 110);

  await button(page, /^운영/).tap();
  await page.getByRole("radio", { name: /번식 우선/ }).tap();
  await expect(button(page, "운영: 번식 우선")).toBeVisible();
  expect(world.seed).toBe(2024);
});

test("최신 저장본이 손상되면 백업으로 이어 하고, 둘 다 손상되면 덮어쓰지 않고 알린다", async ({ page }) => {
  await startGrown(page, 3);
  await expect(page.getByRole("status")).toHaveText("저장됨");
  // 최신본을 2분 전 것으로 만들면 다음 저장 때 백업으로 넘어간다.
  await store(page, { current: { savedAt: Date.now() - 100_000 } });
  await expect.poll(async () => (await store(page)).previous !== undefined, { timeout: 12_000 }).toBe(true);
  await page.goto("/lab.html"); // 게임의 자동 저장을 멈춘다
  await store(page, { current: { version: 999 } });
  await page.goto("/");
  await expect(page.getByText("조금 전 저장본으로 이어 합니다")).toBeVisible({ timeout: 20_000 });
  expect((await store(page)).broken?.version).toBe(999);

  await expect(page.getByRole("status")).toHaveText("저장됨");
  await page.goto("/lab.html");
  await store(page, { current: { version: 999 }, previous: { version: 999 } });
  await page.goto("/");
  await expect(page.getByText("저장한 왕국을 불러오지 못했습니다")).toBeVisible();
  await page.waitForTimeout(5500);
  expect((await store(page)).current?.version).toBe(999);
  await button(page, "새로 시작").tap();
  await start(page);
  await expect(page.getByRole("status")).toHaveText("저장됨");
});

test("오래 비웠다 돌아오면 그동안을 따라잡아 알려 준다", async ({ page }) => {
  await startGrown(page, 3);
  await expect(page.getByRole("status")).toHaveText("저장됨");
  const clock = await page.locator('header [data-chip="시각"]').innerText();
  await page.goto("/lab.html");
  await store(page, { current: { savedAt: Date.now() - 3_600_000 } });
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "자리를 비운 동안", exact: true })).toContainText("6분이 흘렀습니다", { timeout: 40_000 });
  await button(page, "확인").tap();
  expect(await page.locator('header [data-chip="시각"]').innerText()).not.toBe(clock);
});

test("두 탭에서 열면 한쪽만 진행한다", async ({ page, context }) => {
  await startGrown(page, 2);
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByText("다른 탭에서 진행 중입니다")).toBeVisible();
  await other.getByRole("button", { name: "여기서 이어 하기" }).tap();
  await expect(other.locator(".frame")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("다른 탭에서 진행 중입니다")).toBeVisible();
  // 다른 탭에서 멈춰 두었으면 되찾아도 멈춰 있다.
  await other.getByRole("button", { name: "일시정지" }).tap();
  await page.getByRole("button", { name: "여기서 이어 하기" }).tap();
  await expect(page.getByRole("button", { name: "일시정지" })).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
  await other.close();
});

test("진행 중에 저장 파일을 고르면 덮어쓰기 전에 묻고, 상단이 늘어도 화면이 잘리지 않는다", async ({ page }) => {
  const game = await startGrown(page, 2);
  await button(page, "일시정지").tap();
  const before = await number(page, "개미");
  const old = Game.create(7);
  const buffer = Buffer.from(encodeSave(toSave(old, Date.now())));
  await button(page, "설정").tap();
  await page.getByLabel("저장 파일", { exact: true }).setInputFiles({ name: "옛날.json", mimeType: "application/json", buffer });
  await expect(page.getByText("이 왕국을 불러올까요?")).toBeVisible();
  await button(page, "취소").tap();
  expect(await number(page, "개미")).toBe(before);
  expect(game.colony.ants.count).toBe(before);

  await page.addStyleTag({ content: "header { padding-bottom: 60px !important; }" });
  await expect
    .poll(async () => {
      const stage = (await page.locator(".stage").boundingBox())!;
      const canvas = (await page.locator(".stage canvas").boundingBox())!;
      return Math.abs(stage.height - canvas.height);
    })
    .toBeLessThan(2);
});

test("따라잡는 도중에 빼앗긴 탭은 다시 시작하지도 저장하지도 않는다", async ({ page, context }) => {
  await startGrown(page, 2);
  await expect(page.getByRole("status")).toHaveText("저장됨");
  await page.goto("/lab.html");
  await store(page, { current: { savedAt: Date.now() - 24 * 3_600_000 } });
  await page.goto("/");
  await expect(page.getByText("따라잡는 중")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "여기서 이어 하기" }).tap();
  await expect(page.getByText("다른 탭에서 진행 중입니다")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText("다른 탭에서 진행 중입니다")).toBeVisible();
  await expect(page.locator(".frame")).toHaveCount(0);
  await other.close();
});

test("확인 창을 띄운 채 빼앗기면 그 창으로 덮어쓸 수 없다", async ({ page, context }) => {
  await startGrown(page, 2);
  await button(page, "설정").tap();
  await button(page, "새 왕국").tap();
  await expect(page.getByText("새 왕국을 시작할까요?")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await other.getByRole("button", { name: "여기서 이어 하기" }).tap();
  await expect(page.getByText("다른 탭에서 진행 중입니다")).toBeVisible();
  await expect(page.getByText("새 왕국을 시작할까요?")).toHaveCount(0);
  await other.close();
});

test("멈춰 둔 왕국은 앱을 닫았다 열어도 멈춰 있고, 가려진 채 시작하면 그 시간도 따라잡는다", async ({ page }) => {
  await startGrown(page, 2);
  await button(page, "일시정지").tap();
  await expect(page.getByRole("status")).toHaveText("저장됨");
  await page.goto("/lab.html");
  await store(page, { current: { savedAt: Date.now() - 3_600_000 } });
  await page.goto("/");
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("dialog", { name: "자리를 비운 동안", exact: true })).toHaveCount(0);
  const clock = await page.locator('header [data-chip="시각"]').innerText();
  await page.waitForTimeout(3000);
  expect(await page.locator('header [data-chip="시각"]').innerText()).toBe(clock);

  // 가려진 채로 열렸다가 한 시간 뒤에 보이는 상황을 흉내 낸다.
  await button(page, "1배속").tap();
  await page.addInitScript(() => {
    const now = Date.now.bind(Date);
    const w = window as unknown as { shown?: boolean };
    Object.defineProperty(document, "hidden", { get: () => !w.shown });
    Date.now = () => now() + (w.shown ? 3_600_000 : 0);
  });
  await page.reload();
  await expect(page.locator(".frame")).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    (window as unknown as { shown: boolean }).shown = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("dialog", { name: "자리를 비운 동안", exact: true })).toContainText("분이 흘렀습니다", { timeout: 40_000 });
});

test("목표와 겨울 카드가 가로세로 어느 화면에서도 잘리지 않고, 겨울 카드는 운영을 연다", async ({ page }) => {
  await startGrown(page, 15); // 첫 겨울 3분 전. 비축이 모자란다
  for (const size of [{ width: 844, height: 390 }, { width: 667, height: 375 }, { width: 390, height: 844 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(size);
    for (const name of [".goal", ".season"]) {
      const card = page.locator(name);
      const box = (await card.boundingBox())!;
      expect(box.x + box.width, `${name} ${size.width}`).toBeLessThanOrEqual(size.width);
      expect(await card.evaluate((e) => e.scrollWidth - e.clientWidth), `${name} ${size.width}`).toBeLessThanOrEqual(1);
    }
  }
  await page.locator(".season").tap();
  await expect(page.getByRole("radio", { name: /식량 우선/ })).toBeVisible();
});
