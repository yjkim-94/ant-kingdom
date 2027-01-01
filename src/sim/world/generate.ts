import { SPECIES } from "../../config/species";
import { WORLD } from "../../config/world";
import { valueNoise } from "../core/noise";
import { Rng } from "../core/rng";
import { Grid, isDiggable, Terrain } from "./grid";
import type { Root, World } from "./world";

/** 같은 시드는 항상 같은 월드를 만든다. 진행 조건을 못 채운 배치는 버리고 다시 만든다. */
export function generateWorld(seed: number): World {
  let last: string[] = [];
  for (let attempt = 0; attempt < WORLD.maxAttempts; attempt++) {
    const world = build(seed, new Rng(seed + Math.imul(attempt, 0x9e3779b1)));
    last = findProblems(world);
    if (last.length === 0) return world;
  }
  throw new Error(`시드 ${seed}로 월드를 만들지 못했습니다: ${last.join(", ")}`);
}

function build(seed: number, rng: Rng): World {
  const { width: W, height: H, surfaceY: S } = WORLD;
  const grid = new Grid(W, H, S);
  const { terrain } = grid;
  const start = { x: Math.round(rng.range(W * 0.4, W * 0.6)), y: S + Math.round(rng.range(6, 9)) };
  const world: World = { seed, species: SPECIES[0]!.id, grid, start, rocks: [], waters: [], roots: [], deposits: [] };

  // 1. 진행에 꼭 필요한 곳을 먼저 비워 둔다: 시작 방 주변, 지표로 가는 길, 첫 자원으로 가는 길
  const reserved = new Uint8Array(W * H);
  const reserve = (cx: number, cy: number, r: number) =>
    cells(grid, cx, cy, r, r, (i) => {
      reserved[i] = 1;
    });
  reserve(start.x, start.y, WORLD.start.clearRadius);
  let px = start.x;
  for (let y = start.y; y >= S; y--) {
    px = Math.min(W - 6, Math.max(5, px + rng.range(-0.8, 0.8)));
    reserve(px, y, WORLD.corridorHalfWidth);
  }
  const angle = rng.range(-0.25, Math.PI + 0.25); // 시작 방의 옆이나 아래
  const dist = rng.range(WORLD.deposits.nearMin, WORLD.deposits.nearMax);
  const near = { x: Math.round(start.x + Math.cos(angle) * dist), y: Math.round(start.y + Math.sin(angle) * dist) };
  for (let t = 0; t <= 1; t += 0.04)
    reserve(start.x + (near.x - start.x) * t, start.y + (near.y - start.y) * t, WORLD.corridorHalfWidth);

  /** 타원 자리가 비었는지. pad만큼 여유를 둔다. */
  const free = (x: number, y: number, rx: number, ry: number, pad: number) => {
    if (x - rx < 2 || x + rx > W - 2 || y - ry < S + 2 || y + ry > H - 2) return false;
    let ok = true;
    cells(grid, x, y, rx + pad, ry + pad, (i) => {
      if (reserved[i] || terrain[i] !== Terrain.Soil) ok = false;
    });
    return ok;
  };
  const place = (count: number, tryOne: () => boolean) => {
    for (let tries = 0, n = 0; n < count && tries < count * 30; tries++) if (tryOne()) n++;
  };

  // 2. 지하수는 깊은 곳에만 둔다.
  place(WORLD.waters.count, () => {
    const w = { x: rng.range(4, W - 4), y: rng.range(S + (H - S) * 0.5, H - 4), rx: rng.range(3, 6), ry: rng.range(1.6, 2.8) };
    if (!free(w.x, w.y, w.rx, w.ry, 2)) return false;
    world.waters.push(w);
    cells(grid, w.x, w.y, w.rx, w.ry, (i) => {
      terrain[i] = Terrain.Water;
    });
    return true;
  });

  // 3. 자원: 하나는 시작 방 가까이, 나머지는 서로 떨어뜨린다.
  const addDeposit = (x: number, y: number) => {
    const id = world.deposits.length + 1;
    world.deposits.push({ id, x, y });
    const size = 4 + rng.int(5);
    let cx = x;
    let cy = y;
    for (let k = 0; k < size; k++) {
      const i = grid.index(cx, cy);
      if (terrain[i] === Terrain.Soil) {
        terrain[i] = Terrain.Deposit;
        grid.resource[i] = id;
      }
      cx = Math.min(x + 2, Math.max(x - 2, cx + rng.int(3) - 1));
      cy = Math.min(y + 1, Math.max(y - 1, cy + rng.int(3) - 1));
    }
  };
  addDeposit(near.x, near.y);
  place(WORLD.deposits.count - 1, () => {
    const x = 4 + rng.int(W - 8);
    const y = S + 6 + rng.int(H - S - 10);
    if (!free(x, y, 2, 1.5, 1)) return false;
    if (world.deposits.some((d) => Math.hypot(d.x - x, d.y - y) < WORLD.deposits.spacing)) return false;
    addDeposit(x, y);
    return true;
  });

  // 4. 장애물은 남은 자리에만 둔다.
  place(WORLD.rocks.count, () => {
    const r = rng.range(WORLD.rocks.min, WORLD.rocks.max);
    const rock = { x: rng.range(3, W - 3), y: rng.range(S + 3, H - 3), r, tilt: rng.range(-0.6, 0.6) };
    if (!free(rock.x, rock.y, r, r * 0.8, 1)) return false;
    world.rocks.push(rock);
    cells(grid, rock.x, rock.y, r, r * 0.77, (i) => {
      terrain[i] = Terrain.Rock;
    });
    return true;
  });
  for (let n = 0; n < WORLD.roots.count; n++) {
    const root: Root = [{ x: rng.range(3, W - 3), y: S + 0.6 }];
    const length = rng.range(WORLD.roots.minLength, WORLD.roots.maxLength);
    let lean = rng.range(-0.4, 0.4);
    for (let d = 0; d < length; d += 0.8) {
      const tip = root[root.length - 1]!;
      lean = Math.min(0.8, Math.max(-0.8, lean + rng.range(-0.3, 0.3)));
      const next = { x: tip.x + lean * 0.8, y: tip.y + 0.8 };
      const cx = Math.floor(next.x);
      const cy = Math.floor(next.y);
      const i = grid.index(cx, cy);
      if (cx < 2 || cx > W - 3 || reserved[i] || (terrain[i] !== Terrain.Soil && terrain[i] !== Terrain.Root)) break;
      terrain[i] = Terrain.Root;
      root.push(next);
    }
    if (root.length > 3) world.roots.push(root);
    else for (const p of root.slice(1)) terrain[grid.index(Math.floor(p.x), Math.floor(p.y))] = Terrain.Soil;
  }

  // 5. 굳기와 습도: 깊을수록 단단하고, 물 가까이는 축축하다.
  const coarse = valueNoise(rng.int(1 << 30));
  const fine = valueNoise(rng.int(1 << 30));
  for (let y = S; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = grid.index(x, y);
      const depth = (y - S) / (H - S);
      let h = 255 * (0.62 * coarse(x / 11, y / 8) + 0.13 * fine(x / 3, y / 3) + 0.3 * depth);
      if (reserved[i]) h = Math.min(h, WORLD.hardness.hard - 20);
      grid.hardness[i] = Math.min(255, h);
      if (terrain[i] === Terrain.Soil) {
        if (h < WORLD.hardness.soft) terrain[i] = Terrain.SoftSoil;
        else if (h > WORLD.hardness.hard) terrain[i] = Terrain.HardSoil;
      }
      let wet = depth * 0.45;
      for (const w of world.waters) wet = Math.max(wet, 1.35 - 0.35 * Math.hypot((x - w.x) / w.rx, (y - w.y) / w.ry));
      grid.moisture[i] = 255 * Math.min(1, wet);
    }

  // 6. 시작 방
  cells(grid, start.x, start.y, WORLD.start.rx, WORLD.start.ry, (_, x, y) => grid.carve(x, y));
  grid.reveal(start.x, start.y, WORLD.start.revealRadius);
  for (let y = 0; y <= S + 1; y++)
    for (let x = Math.max(0, start.x - WORLD.start.surfaceReveal); x <= Math.min(W - 1, start.x + WORLD.start.surfaceReveal); x++)
      grid.explored[grid.index(x, y)] = 1;
  return world;
}

/** 진행을 막는 문제 목록. 비어 있으면 쓸 수 있는 월드다. */
export function findProblems({ grid, start, deposits }: World): string[] {
  const { width: W } = grid;
  const seen = new Uint8Array(grid.dug.length);
  const stack = [grid.index(start.x, start.y)];
  seen[stack[0]!] = 1;
  const passable = (x: number, y: number) => grid.walkable(x, y) || grid.canCarve(x, y);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W;
    const y = (i - x) / W;
    if (y < grid.surfaceY) continue; // 지표를 돌아서 이어지는 길은 인정하지 않는다
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (!passable(nx, ny)) continue;
      const j = grid.index(nx, ny);
      if (!seen[j]) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  const problems: string[] = [];
  if (!seen.subarray((grid.surfaceY - 1) * W, grid.surfaceY * W).includes(1)) problems.push("지표에 닿을 수 없음");
  let soil = 0;
  let reached = 0;
  const found = new Set<number>();
  grid.terrain.forEach((t, i) => {
    const x = i % W;
    if (!isDiggable(t) || x < 1 || x >= W - 1 || i >= W * (grid.height - 1)) return;
    soil++;
    if (!seen[i]) return;
    reached++;
    if (grid.resource[i]) found.add(grid.resource[i]!);
  });
  if (reached / soil < WORLD.minReachable) problems.push("고립된 흙이 많음");
  if (found.size < deposits.length) problems.push("닿을 수 없는 자원이 있음");
  if (deposits.length < WORLD.deposits.count / 2) problems.push("자원이 부족함");
  return problems;
}

/** 타원에 중심이 들어오는 셀을 순회한다. */
function cells(
  grid: Grid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  visit: (i: number, x: number, y: number) => void,
): void {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
      if (grid.inside(x, y) && ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) visit(grid.index(x, y), x, y);
}
