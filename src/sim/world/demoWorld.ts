import type { Rng } from "../core/rng";
import { Grid, Terrain } from "./grid";

export interface Rock {
  x: number;
  y: number;
  r: number;
  tilt: number;
}
export interface Site {
  name: string;
  kind: "queen" | "nursery" | "storage" | "dig" | "food" | "dump";
  x: number;
  y: number;
}
export interface DemoWorld {
  grid: Grid;
  rocks: Rock[];
  sites: Site[];
}

// 컨셉 이미지의 배치를 옮긴 고정 구조. 절차적 생성은 M1에서 만든다.
const ROOMS: [Site["kind"], string, number, number, number, number][] = [
  ["queen", "여왕방", 48, 27, 8, 4.6],
  ["nursery", "육아실", 35, 43, 6.5, 4],
  ["storage", "식량 저장실", 61, 42, 6.5, 4],
  ["dig", "굴착지 1", 30, 18, 4.5, 3],
  ["dig", "굴착지 2", 17, 29, 4.5, 3],
  ["dig", "굴착지 3", 17, 43, 4.5, 3],
  ["food", "뿌리 수액", 81, 27, 4.5, 3],
];
const TUNNELS: [number, number][][] = [
  [[65, 7], [65, 12], [61, 17], [56, 21], [50, 26]],
  [[30, 18], [36, 21], [41, 25], [48, 27]],
  [[17, 29], [26, 31], [36, 31], [44, 29]],
  [[17, 43], [23, 39], [28, 35], [31, 31]],
  [[44, 30], [41, 36], [36, 42]],
  [[52, 30], [55, 35], [60, 41]],
  [[52, 29], [62, 31], [72, 30], [81, 27]],
  [[70, 30], [73, 37], [80, 43]],
];

export function createDemoWorld(width: number, height: number, surfaceY: number, rng: Rng): DemoWorld {
  const grid = new Grid(width, height, surfaceY);
  const disc = (cx: number, cy: number, rx: number, ry = rx) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++)
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) grid.carve(x, y);
  };
  for (const [, , x, y, rx, ry] of ROOMS) disc(x, y, rx, ry);
  for (const line of TUNNELS)
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1]!;
      const [bx, by] = line[k]!;
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
      for (let s = 0; s <= steps; s++)
        disc(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps, rng.range(1.25, 1.75));
    }

  const rocks: Rock[] = [];
  for (let tries = 0; tries < 400 && rocks.length < 34; tries++) {
    const r = rng.range(0.7, 2.6);
    const x = rng.range(3, width - 3);
    const y = rng.range(surfaceY + 3, height - 3);
    const R = Math.ceil(r + 1);
    let free = !rocks.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 1);
    for (let dy = -R; free && dy <= R; dy++)
      for (let dx = -R; free && dx <= R; dx++) free = !grid.walkable(Math.floor(x + dx), Math.floor(y + dy));
    if (!free) continue;
    rocks.push({ x, y, r, tilt: rng.range(-0.6, 0.6) });
    for (let cy = Math.floor(y - r); cy <= y + r; cy++)
      for (let cx = Math.floor(x - r); cx <= x + r; cx++)
        if (grid.inside(cx, cy) && Math.hypot(cx + 0.5 - x, (cy + 0.5 - y) * 1.3) <= r)
          grid.terrain[grid.index(cx, cy)] = Terrain.Rock;
  }

  const sites: Site[] = ROOMS.map(([kind, name, x, y, , ry]) => ({ kind, name, x, y: Math.round(y + ry / 2) }));
  sites.push(
    { kind: "food", name: "왼쪽 풀밭", x: 22, y: surfaceY - 1 },
    { kind: "food", name: "오른쪽 풀밭", x: 88, y: surfaceY - 1 },
    { kind: "dump", name: "흙 더미", x: 58, y: surfaceY - 1 },
  );
  return { grid, rocks, sites };
}
