import { type ChamberKind, GROWTH, NEST } from "../../config/nest";
import { WORLD } from "../../config/world";
import { valueNoise } from "../core/noise";
import { MinHeap } from "../core/heap";
import { Rng } from "../core/rng";
import { type Grid, isDiggable, Terrain } from "./grid";
import type { World } from "./world";

export interface Point {
  x: number;
  y: number;
}
export interface PlannedChamber {
  kind: ChamberKind;
  /** 바닥 한가운데 */
  x: number;
  y: number;
  w: number;
  h: number;
  cells: number[];
  /** 이 방까지 이어지는 통로 */
  path: number[];
}
export interface NestPlan {
  /** 지표에서 창설방까지의 입구 */
  entrance: number[];
  /** 만드는 순서대로 늘어놓은 방 */
  chambers: PlannedChamber[];
  /** 지름길. after번째 방까지 만든 뒤에 뚫는다. */
  links: { after: number; cells: number[] }[];
}

/**
 * 방 count개까지 자란 굴을 설계한다. 같은 월드에서 count가 커져도 앞의 방은 그대로다.
 * 통로는 무른 흙을 골라 가므로 땅마다 다른 모양으로 휜다.
 */
export function planNest(world: World, count: number): NestPlan {
  const { grid, start, seed } = world;
  const S = grid.surfaceY;
  const deep = grid.height - 4 - S;
  const bend = valueNoise(seed ^ 0x3c6ef372);
  const rough = valueNoise(seed ^ 0x1b873593);
  const plan: NestPlan = { entrance: [], chambers: [], links: [] };
  let dug: number[] = [];
  const taken = new Uint8Array(grid.dug.length);

  const side = start.x < grid.width / 2 ? 1 : -1; // 공간이 넓은 쪽을 먼저 쓴다
  const clampX = (x: number, pad: number) => Math.min(grid.width - 1 - pad, Math.max(pad, x));
  const shaftX = (shaft: number, y: number) =>
    clampX(start.x + shaft * side * NEST.shaftGap + (bend(shaft * 7 + 20, y / 9) - 0.5) * 2 * NEST.sway, 7);
  const tunnel = (from: Point, to: Point) => {
    const path = route(grid, taken, rough, from, to);
    if (path) dug.push(...widen(grid, path, rough));
    return path !== undefined;
  };

  // 지표에서 창설방으로 내려오는 입구
  tunnel({ x: clampX(start.x + (bend(3, 1) - 0.5) * 12, 4), y: S }, start);
  plan.entrance = dug;
  dug = [];
  /** 통로마다 지금까지 내려간 끝 */
  const tips = new Map<number, Point>();
  // 본통로는 창설방의 옆으로 나가서 내려간다. 여왕이 선 바닥을 뚫지 않는다.
  const exit = nearestOpen(grid, { x: clampX(start.x + side * (WORLD.start.rx + 2.5), 5) | 0, y: start.y + 2 });
  tips.set(0, tunnel(start, exit) ? exit : { x: start.x, y: start.y });

  for (const [index, spec] of GROWTH.slice(0, count).entries()) {
    const rng = new Rng(seed ^ Math.imul(index + 1, 0x9e3779b1));
    if (!tips.has(spec.shaft)) {
      // 곁통로는 창설방 옆에서 지표와 나란히 뻗은 뒤 내려간다.
      const y = Math.round(S + 2 + NEST.galleryDepth * deep);
      const turn = nearestOpen(grid, { x: Math.round(shaftX(spec.shaft, y)), y });
      if (!tunnel(start, turn)) continue;
      tips.set(spec.shaft, turn);
    }
    // 자리가 좁으면 방을 줄여서라도 만든다.
    let spot: Spot | undefined;
    for (const size of [1, 0.85, 0.7, 0.55]) {
      const fit = { w: spec.w * size, h: spec.h * size };
      spot = findSpot(grid, taken, rng, fit, (y) => shaftX(spec.shaft, y), S + spec.depth * deep);
      if (spot) break;
    }
    if (!spot) continue;
    const cells = chamberCells(grid, spot, rough);
    // 방 옆을 지나도록 통로를 먼저 내린 뒤, 짧은 목으로 방에 들어간다.
    const tip = tips.get(spec.shaft)!;
    const node = nearestOpen(grid, { x: Math.round(spot.x - spot.dir * (spot.w / 2 + NEST.neck)), y: Math.round(spot.y - spot.h * 0.5) });
    const door = { x: spot.x, y: spot.y - 1 };
    // 목 자리가 암석이면 방을 거쳐 내려간다.
    if (tunnel(tip, node) && tunnel(node, door)) tips.set(spec.shaft, node);
    else if (tunnel(tip, door)) tips.set(spec.shaft, door);
    else continue;
    for (const i of cells) taken[i] = 1;
    plan.chambers.push({ kind: spec.kind, x: spot.x, y: spot.y, w: spot.w, h: spot.h, cells, path: [...new Set(dug)] });
    dug = []; // 방을 못 만든 차례의 통로는 다음 방의 통로에 이어 붙인다
  }

  // 편의를 위한 지름길: 실제 굴은 지표 근처까지 올라가야 옆 통로로 갈 수 있다.
  const queen = plan.chambers.find((c) => c.kind === "queen");
  if (queen)
    for (const shaft of [1, -1]) {
      const x = start.x + shaft * side * NEST.shaftGap;
      const near = plan.chambers
        .filter((c) => c !== queen && Math.abs(c.x - x) < NEST.shaftGap * 0.6)
        .sort((a, b) => Math.abs(a.y - queen.y) - Math.abs(b.y - queen.y))[0];
      if (!near) continue;
      dug = [];
      tunnel({ x: queen.x, y: queen.y - 1 }, { x: near.x, y: near.y - 1 });
      const after = Math.max(plan.chambers.indexOf(near), plan.chambers.indexOf(queen)) + 1;
      plan.links.push({ after, cells: [...new Set(dug)] });
    }
  return prune(grid, grid.index(start.x, start.y), plan);
}

/** 순서대로 팠을 때 닿을 수 있는 칸. 이미 이어진 굴도 포함한다. */
export function reachable(grid: Grid, home: number, groups: number[][]): Uint8Array {
  const W = grid.width;
  const open = new Uint8Array(grid.dug.length);
  const around = (i: number) => [i + 1, i - 1, i + W, i - W];
  const flood = (from: number, allowed: (i: number) => boolean) => {
    const stack = [from];
    open[from] = 1;
    while (stack.length)
      for (const j of around(stack.pop()!))
        if (!open[j] && allowed(j)) {
          open[j] = 1;
          stack.push(j);
        }
  };
  flood(home, (i) => grid.dug[i] === 1);
  for (const group of groups) {
    const wanted = new Set(group);
    for (const i of wanted)
      if (!open[i] && around(i).some((j) => open[j])) flood(i, (j) => wanted.has(j) || grid.dug[j] === 1);
  }
  return open;
}

/** 끝내 닿을 수 없는 칸을 뺀다. 하나라도 남으면 방이 완성되지 않는다. */
function prune(grid: Grid, home: number, plan: NestPlan): NestPlan {
  const rooms = plan.chambers.map((c) => [...c.path, ...c.cells]);
  const open = reachable(grid, home, [plan.entrance, ...rooms, ...plan.links.map((l) => l.cells)]);
  const keep = (cells: number[]) => cells.filter((i) => open[i]);
  plan.entrance = keep(plan.entrance);
  for (const c of plan.chambers) [c.path, c.cells] = [keep(c.path), keep(c.cells)];
  for (const l of plan.links) l.cells = keep(l.cells);
  plan.chambers = plan.chambers.filter((c) => c.cells.length > 0);
  return plan;
}

/** 지정한 자리에 지을 방. 이미 파 놓은 공간도 방으로 삼을 수 있다. */
export function designRoom(
  world: World,
  home: number,
  nest: readonly number[],
  others: Uint8Array,
  spot: { x: number; y: number; w: number; h: number },
): { cells: number[]; path: number[]; blocked: number; overlap: number } {
  const { grid, seed } = world;
  const W = grid.width;
  const rough = valueNoise(seed ^ 0x1b873593);
  const door = grid.index(spot.x, spot.y - 1);
  const all = chamberCells(grid, { ...spot, dir: 1 }, rough);
  const cells = all.filter((i) => !others[i]);
  let blocked = 0;
  for (let y = Math.ceil(spot.y - spot.h * 0.7); y <= spot.y; y++)
    for (let x = Math.ceil(spot.x - spot.w * 0.4); x <= spot.x + spot.w * 0.4; x++) if (!grid.canCarve(x, y) && !walk(grid, x, y)) blocked++;
  const result = { cells, path: [] as number[], blocked, overlap: all.length - cells.length };
  if (!grid.canCarve(spot.x, spot.y - 1) && !walk(grid, spot.x, spot.y - 1)) return { ...result, blocked: 999 };

  let from = home;
  let near = Number.POSITIVE_INFINITY;
  for (const i of nest) {
    const d = Math.hypot((i % W) - spot.x, Math.floor(i / W) - spot.y);
    if (d < near) {
      near = d;
      from = i;
    }
  }
  const path = route(grid, others, rough, { x: from % W, y: Math.floor(from / W) }, { x: spot.x, y: spot.y - 1 });
  if (!path) return { ...result, blocked: 999 };
  result.path = widen(grid, path, rough);
  const open = reachable(grid, home, [[...result.path, ...cells]]);
  result.path = result.path.filter((i) => open[i]);
  result.cells = open[door] ? cells.filter((i) => open[i]) : [];
  return result;
}

export function carvePlan(grid: Grid, plan: NestPlan): void {
  for (const cells of [plan.entrance, ...plan.chambers.flatMap((c) => [c.path, c.cells]), ...plan.links.map((l) => l.cells)])
    for (const i of cells) grid.carve(i % grid.width, Math.floor(i / grid.width));
}

/** 암석 위로 잡힌 지점을 가장 가까운 흙으로 옮긴다. */
function nearestOpen(grid: Grid, p: Point): Point {
  for (let r = 0; r < 8; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && (grid.canCarve(p.x + dx, p.y + dy) || walk(grid, p.x + dx, p.y + dy)))
          return { x: p.x + dx, y: p.y + dy };
  return p;
}

const TRIES = 240;
interface Spot extends Point {
  w: number;
  h: number;
  /** 통로에서 방이 놓인 방향 */
  dir: number;
}

/** 원하는 깊이 근처에서 암석과 물을 피한 자리를 찾는다. */
function findSpot(
  grid: Grid,
  taken: Uint8Array,
  rng: Rng,
  spec: { w: number; h: number },
  shaftX: (y: number) => number,
  depth: number,
): Spot | undefined {
  const { w, h } = spec;
  let best: Spot | undefined;
  let bestCost = Number.POSITIVE_INFINITY;
  const prefer = rng.next() < 0.5 ? 1 : -1;
  for (let k = 0; k < TRIES; k++) {
    const dir = k % 3 === 2 ? -prefer : prefer;
    const spread = k / TRIES;
    const y = Math.round(Math.min(grid.height - 3, depth + (rng.next() - 0.5) * 16 * spread));
    const x = Math.round(shaftX(y) + dir * (w / 2 + rng.range(-0.5, 3)) + (rng.next() - 0.5) * 16 * spread);
    if (x - w / 2 - NEST.neck < 3 || x + w / 2 + NEST.neck > grid.width - 3 || y - h < grid.surfaceY + 2) continue;
    if (!grid.canCarve(x, y - 1)) continue;
    let blocked = 0;
    let overlap = 0;
    for (let cy = Math.floor(y - h - 2); cy <= y + 2; cy++)
      for (let cx = Math.floor(x - w / 2 - 2); cx <= x + w / 2 + 2; cx++) {
        if (!grid.inside(cx, cy)) continue;
        const i = grid.index(cx, cy);
        if (taken[i] || grid.dug[i]) overlap++;
        else if (!isDiggable(grid.terrain[i]!)) blocked++;
      }
    // 암석이 조금 걸치는 것은 괜찮지만 다른 방과 겹치면 안 된다.
    if (overlap > 0 || blocked > w * h * 0.3) continue;
    const cost = blocked * 1.5 + Math.abs(y - depth) * 2 + (dir === prefer ? 0 : 2);
    if (cost < bestCost) {
      bestCost = cost;
      best = { x, y, w, h, dir };
    }
  }
  return best;
}

/** 바닥은 평평하고 천장은 울퉁불퉁한 납작한 방 */
function chamberCells(grid: Grid, { x, y, w, h }: Spot, rough: (x: number, y: number) => number): number[] {
  const out: number[] = [];
  const half = w / 2;
  for (let cx = Math.floor(x - half); cx <= x + half; cx++) {
    const t = Math.abs(cx - x) / half;
    const arch = (1 - Math.min(1, t) ** 2.4) ** 0.65;
    const lobes = 0.55 + 0.75 * rough(cx / 3.2, y + 50); // 갈래진 천장
    const top = y - Math.max(1.2, h * arch * lobes);
    // 가장자리로 갈수록 바닥이 살짝 올라온다.
    const floor = y + (rough(cx / 5, y + 90) - 0.5) * 1.2 - t ** 4 * 1.4;
    for (let cy = Math.ceil(top); cy <= Math.round(floor); cy++) if (grid.canCarve(cx, cy) || walk(grid, cx, cy)) out.push(grid.index(cx, cy));
  }
  return connected(grid, out, grid.index(x, y - 1));
}
/** 암석에 잘려 나간 조각을 뺀다. */
function connected(grid: Grid, cells: number[], from: number): number[] {
  const left = new Set(cells);
  left.delete(from);
  const out = [from];
  for (const i of out) for (const j of [i + 1, i - 1, i + grid.width, i - grid.width]) if (left.delete(j)) out.push(j);
  return out;
}
const walk = (grid: Grid, x: number, y: number) => grid.inside(x, y) && grid.dug[grid.index(x, y)] === 1;

/** 무른 흙을 선호하는 최소 비용 경로. 장애물 가까이는 피한다. */
function route(
  grid: Grid,
  taken: Uint8Array,
  rough: (x: number, y: number) => number,
  from: Point,
  to: Point,
): Point[] | undefined {
  const { width: W, height: H } = grid;
  const cost = (x: number, y: number) => {
    if (x < 2 || x > W - 3 || y < grid.surfaceY || y > H - 3) return Number.POSITIVE_INFINITY;
    const i = grid.index(x, y);
    if (!grid.dug[i] && !isDiggable(grid.terrain[i]!)) return Number.POSITIVE_INFINITY;
    let c = 0.5 + grid.hardness[i]! / 110 + 3.2 * rough(x / 4.5 + 100, y / 4.5) ** 2;
    if (y < grid.surfaceY + 3) c += 3; // 지표 바로 아래로 길게 뚫지 않는다
    if (taken[i]) c += 2;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const t = grid.terrain[grid.index(x + dx, y + dy)];
      if (t === Terrain.Rock || t === Terrain.Water || t === Terrain.Root) c += 4;
    }
    return c;
  };
  const best = new Float32Array(W * H).fill(Number.POSITIVE_INFINITY);
  const prev = new Int32Array(W * H).fill(-1);
  const start = grid.index(Math.round(from.x), Math.round(from.y));
  const goal = grid.index(Math.round(to.x), Math.round(to.y));
  best[start] = 0;
  const heap = new MinHeap();
  heap.push(0, start);
  while (heap.size) {
    const i = heap.pop();
    const d = heap.key;
    if (i === goal) break;
    if (d > best[i]!) continue;
    const x = i % W;
    const y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const c = cost(x + dx, y + dy);
        if (c === Number.POSITIVE_INFINITY) continue;
        // 모서리를 비집고 지나가지 않는다.
        if (dx && dy && (cost(x + dx, y) === Number.POSITIVE_INFINITY || cost(x, y + dy) === Number.POSITIVE_INFINITY)) continue;
        const j = i + dx + dy * W;
        const nd = Math.fround(d + c * (dx && dy ? 1.414 : 1));
        if (nd < best[j]!) {
          best[j] = nd;
          prev[j] = i;
          heap.push(nd, j);
        }
      }
  }
  if (best[goal] === Number.POSITIVE_INFINITY) return undefined;
  const path: Point[] = [];
  for (let i = goal; i >= 0; i = prev[i]!) path.push({ x: i % W, y: Math.floor(i / W) });
  return path.reverse();
}

/** 경로를 부드럽게 다듬고, 굵기가 조금씩 변하는 통로로 넓힌다. */
function widen(grid: Grid, path: Point[], rough: (x: number, y: number) => number): number[] {
  const cells = new Set<number>();
  const at = (k: number) => path[Math.min(path.length - 1, Math.max(0, k))]!;
  const disc = (cx: number, cy: number, r: number) => {
    for (let y = Math.floor(cy - r); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r); x <= cx + r + 1; x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && grid.canCarve(x, y)) cells.add(grid.index(x, y));
  };
  path.forEach((p, k) => {
    let sx = 0;
    let sy = 0;
    for (let j = -2; j <= 2; j++) {
      sx += at(k + j).x / 5;
      sy += at(k + j).y / 5;
    }
    disc(sx, sy, NEST.tunnel.min + (NEST.tunnel.max - NEST.tunnel.min) * rough(p.x / 4 + 200, p.y / 4));
    // 다듬은 길이 장애물에 걸려도 원래 경로는 끊기지 않게 한다.
    disc(p.x, p.y, 1);
  });
  return [...cells];
}
