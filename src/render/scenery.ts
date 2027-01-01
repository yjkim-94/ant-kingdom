import type { ChamberKind } from "../config/nest";
import type { Grid } from "../sim/world/grid";
import { Terrain } from "../sim/world/grid";
import type { Rock, Root, Water } from "../sim/world/world";

type Ctx = CanvasRenderingContext2D;
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** 좌표에서 늘 같은 값을 얻는 난수(0~1). 화면 장식에만 쓴다. */
export function scatter(x: number, y: number, k = 0): number {
  let h = Math.imul(Math.floor(x) + 7919 * k, 374761393) ^ Math.imul(Math.floor(y) + 104729 * k, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 모서리를 살짝 둥글린 다각형 */
function polygon(c: Ctx, points: readonly (readonly [number, number])[], round = 0.18): void {
  c.beginPath();
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length]!;
    const [nx, ny] = points[(i + 1) % points.length]!;
    const ax = x + (px - x) * round;
    const ay = y + (py - y) * round;
    c[i ? "lineTo" : "moveTo"](ax, ay);
    c.quadraticCurveTo(x, y, x + (nx - x) * round, y + (ny - y) * round);
  });
  c.closePath();
}

/** 자갈, 짧은 균열, 잔뿌리. 굴에서 반 칸 이상 떨어진 흙에만 둔다. */
export function drawPebbles(c: Ctx, grid: Grid, box: Box): void {
  const solid = (x: number, y: number) =>
    grid.inside(x, y) && y >= grid.surfaceY && !grid.dug[grid.index(x, y)] && grid.terrain[grid.index(x, y)] !== Terrain.Rock && grid.terrain[grid.index(x, y)] !== Terrain.Water;
  for (let y = box.y0; y < box.y1; y++)
    for (let x = box.x0; x < box.x1; x++) {
      let ok = true;
      for (let dy = -1; ok && dy <= 1; dy++) for (let dx = -1; ok && dx <= 1; dx++) ok = solid(x + dx, y + dy);
      if (!ok) continue;
      const roll = scatter(x, y, 1);
      const px = x + scatter(x, y, 2);
      const py = y + scatter(x, y, 3);
      const turn = scatter(x, y, 4) * 3;
      if (roll < 0.26) {
        const r = 0.07 + scatter(x, y, 5) ** 2 * 0.24;
        c.fillStyle = "#1e120b88";
        c.beginPath();
        c.ellipse(px + 0.03, py + r * 0.45, r * 1.15, r * 0.8, turn, 0, 7);
        c.fill();
        c.fillStyle = ["#8a745c", "#6f5b49", "#a08a70", "#5b4a3d"][Math.floor(scatter(x, y, 6) * 4)]!;
        c.beginPath();
        c.ellipse(px, py, r * 1.1, r * 0.78, turn, 0, 7);
        c.fill();
        c.fillStyle = "#ffffff26";
        c.beginPath();
        c.ellipse(px - r * 0.25, py - r * 0.3, r * 0.5, r * 0.25, turn, 0, 7);
        c.fill();
      } else if (roll < 0.33) {
        c.strokeStyle = "#1e120b77";
        c.lineWidth = 0.05;
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + 0.5, py + 0.25 * Math.cos(turn));
        c.lineTo(px + 0.9, py + 0.5 * Math.sin(turn));
        c.stroke();
      } else if (roll < 0.33 + 0.07 * Math.max(0, 1 - (y - grid.surfaceY) / 22)) {
        c.strokeStyle = "#a98a6355";
        c.lineWidth = 0.045;
        c.beginPath();
        c.moveTo(px, py - 0.6);
        c.bezierCurveTo(px + 0.4, py - 0.2, px - 0.4, py + 0.3, px + 0.2, py + 1);
        c.stroke();
      }
    }
}

/** 면이 나뉜 돌. 모양은 자리마다 다르고, 빛은 늘 왼쪽 위에서 온다. */
export function drawRock(c: Ctx, { x, y, r, tilt }: Rock): void {
  const seed = (k: number) => scatter(x * 100, y * 100, k);
  const n = 6 + Math.floor(seed(1) * 4);
  const ring = Array.from({ length: n }, (_, k) => {
    const a = ((k + (seed(k + 10) - 0.5) * 0.5) / n) * Math.PI * 2 + tilt;
    const d = r * (1 + (seed(k + 30) - 0.5) * 0.3);
    return [Math.cos(a) * d, Math.sin(a) * d * 0.78] as const;
  });
  c.save();
  c.translate(x, y);
  c.save();
  c.translate(r * 0.06, r * 0.13);
  c.scale(1.07, 1.07);
  polygon(c, ring);
  c.fillStyle = "#170e08b0";
  c.fill();
  c.restore();

  polygon(c, ring);
  c.fillStyle = "#6e6a64";
  c.fill();
  c.save();
  c.clip();
  // 안쪽 면의 꼭짓점을 왼쪽 위로 밀어 윗면을 만든다.
  const top = ring.map(([px, py]) => [px * 0.56 - r * 0.14, py * 0.52 - r * 0.2] as const);
  ring.forEach((p, k) => {
    const q = ring[(k + 1) % n]!;
    const mx = (p[0] + q[0]) / 2;
    const my = (p[1] + q[1]) / 2;
    const lit = Math.max(-1, Math.min(1, (-mx * 0.55 - my * 0.95) / (r * 0.8)));
    const v = Math.round(98 + lit * 46 + (seed(k + 50) - 0.5) * 12);
    c.beginPath();
    c.moveTo(p[0], p[1]);
    c.lineTo(q[0], q[1]);
    c.lineTo(top[(k + 1) % n]![0], top[(k + 1) % n]![1]);
    c.lineTo(top[k]![0], top[k]![1]);
    c.closePath();
    c.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
    c.fill();
  });
  polygon(c, top, 0.1);
  const g = c.createLinearGradient(-r * 0.6, -r * 0.6, r * 0.4, r * 0.3);
  g.addColorStop(0, "#bab6ac");
  g.addColorStop(1, "#8d8981");
  c.fillStyle = g;
  c.fill();
  // 얼룩과, 일부에만 있는 금
  for (let k = 0; k < 7; k++) {
    c.fillStyle = k % 2 ? "#ffffff18" : "#2b272430";
    c.beginPath();
    c.ellipse((seed(k + 70) - 0.5) * r * 1.5, (seed(k + 80) - 0.5) * r, r * 0.07, r * 0.05, k, 0, 7);
    c.fill();
  }
  if (seed(90) < 0.45 && r > 1.1) {
    c.strokeStyle = "#2b272499";
    c.lineWidth = 0.05;
    c.beginPath();
    c.moveTo(-r * 0.5, -r * 0.3);
    c.lineTo(-r * 0.1, -r * 0.02);
    c.lineTo(r * 0.05, r * 0.3);
    c.lineTo(r * 0.4, r * 0.45);
    c.stroke();
  }
  c.restore();
  polygon(c, ring);
  c.strokeStyle = "#2a211b";
  c.lineWidth = 0.08;
  c.stroke();
  c.restore();
}

export function drawWater(c: Ctx, { x, y, rx, ry }: Water): void {
  const shape = (k: number) => {
    c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const wobble = k * (1 + 0.06 * Math.sin(a * 3 + x) + 0.04 * Math.sin(a * 5 + y));
      c[i ? "lineTo" : "moveTo"](x + Math.cos(a) * rx * wobble, y + Math.sin(a) * ry * wobble);
    }
    c.closePath();
  };
  // 물가의 젖은 흙
  for (const [k, color] of [[1.28, "#1a110b40"], [1.16, "#1a110b70"], [1.06, "#120b07"]] as const) {
    shape(k);
    c.fillStyle = color;
    c.fill();
  }
  shape(1);
  const g = c.createLinearGradient(0, y - ry, 0, y + ry);
  g.addColorStop(0, "#17333d");
  g.addColorStop(0.28, "#1f4a58");
  g.addColorStop(0.3, "#8fc9cf");
  g.addColorStop(0.35, "#4f93a1");
  g.addColorStop(1, "#173a49");
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  c.lineCap = "round";
  for (let k = 0; k < 6; k++) {
    const wx = x + (scatter(x, y, k) - 0.55) * rx * 1.5;
    const wy = y + (-0.25 + 0.2 * k) * ry;
    c.strokeStyle = k < 2 ? "#dff5f266" : "#bfe6e62e";
    c.lineWidth = 0.08;
    c.beginPath();
    c.moveTo(wx, wy);
    c.quadraticCurveTo(wx + 0.5, wy - 0.12, wx + 0.9 + scatter(x, y, k + 9), wy);
    c.stroke();
  }
  c.restore();
}

export function drawRoot(c: Ctx, root: Root): void {
  c.lineCap = c.lineJoin = "round";
  const width = (i: number) => 0.85 * (1 - i / (root.length + 1)) ** 1.2 + 0.1;
  for (const [color, grow, shift] of [["#1a0f08aa", 0.24, 0.1], ["#4f3520", 0.06, 0.02], ["#8a6440", -0.06, -0.03], ["#b98f5f", -0.42, -0.14]] as const)
    for (let i = 1; i < root.length; i++) {
      const a = root[i - 1]!;
      const b = root[i]!;
      const w = width(i) + grow * width(i) * 1.6;
      if (w <= 0.06) continue;
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(a.x + shift, a.y);
      c.lineTo(b.x + shift, b.y);
      c.stroke();
      if (grow === -0.06 && i % 3 === 0) {
        const side = i % 2 ? 1 : -1;
        const len = 0.8 + scatter(b.x * 10, b.y * 10) * 1.1;
        c.lineWidth = Math.max(0.07, width(i) * 0.35);
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.bezierCurveTo(b.x + side * len * 0.5, b.y + 0.1, b.x + side * len, b.y + 0.5, b.x + side * len * 1.1, b.y + 1.5);
        c.stroke();
      }
    }
}

/** 매장 자원 한 칸: 호박색 결정 */
export function drawNuggets(c: Ctx, x: number, y: number): void {
  for (let k = 0; k < 3; k++) {
    const n = scatter(x, y, k + 20);
    const px = x + 0.5 + (n - 0.5) * 1.2;
    const py = y + 0.5 + (scatter(x, y, k + 30) - 0.5) * 1.2;
    const r = 0.2 + scatter(x, y, k + 40) * 0.2;
    const ring = Array.from({ length: 6 }, (_, j) => {
      const a = (j / 6) * Math.PI * 2 + n * 3;
      const d = r * (0.85 + 0.35 * scatter(x + j, y, k + 50));
      return [px + Math.cos(a) * d * 1.1, py + Math.sin(a) * d] as const;
    });
    c.fillStyle = "#1e120baa";
    c.beginPath();
    c.ellipse(px + 0.04, py + r * 0.35, r * 1.35, r * 1.05, 0, 0, 7);
    c.fill();
    polygon(c, ring, 0.2);
    const g = c.createLinearGradient(px - r, py - r, px + r, py + r);
    g.addColorStop(0, "#fff0b8");
    g.addColorStop(0.35, "#f2ae3e");
    g.addColorStop(1, "#8a4410");
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = "#5a2c0a";
    c.lineWidth = 0.04;
    c.stroke();
    c.beginPath();
    c.moveTo(px - r * 0.5, py - r * 0.1);
    c.lineTo(px - r * 0.1, py - r * 0.55);
    c.strokeStyle = "#fffbe6cc";
    c.lineWidth = 0.05;
    c.stroke();
  }
}

interface Floor {
  x: number;
  y: number;
  /** 이어진 바닥의 왼쪽 끝과 오른쪽 끝 */
  left: number;
  right: number;
}
/** 깔개를 둘 수 있는 바닥. 돌 위, 높은 턱, 짧은 조각은 뺀다. */
function floorLine(grid: Grid, cells: readonly number[]): Floor[] {
  const low = new Map<number, number>();
  for (const i of cells) {
    const x = i % grid.width;
    const y = Math.floor(i / grid.width);
    if (grid.dug[i] && !grid.walkable(x, y + 1)) low.set(x, Math.max(low.get(x) ?? 0, y));
  }
  const bottom = Math.max(...low.values());
  const line = [...low]
    .filter(([x, y]) => y >= bottom - 2 && grid.terrain[grid.index(x, y + 1)] !== Terrain.Rock)
    .sort((a, b) => a[0] - b[0]);
  const out: Floor[] = [];
  for (let k = 0; k < line.length; ) {
    let end = k + 1;
    while (end < line.length && line[end]![0] === line[end - 1]![0] + 1 && line[end]![1] === line[k]![1]) end++;
    if (end - k >= 3) for (let j = k; j < end; j++) out.push({ x: line[j]![0], y: line[j]![1], left: line[k]![0], right: line[end - 1]![0] + 1 });
    k = end;
  }
  return out;
}

/** 방마다 다른 깔개와 소품. 이름표 없이도 쓰임을 알아볼 수 있게 한다. */
export function drawFurnishing(c: Ctx, grid: Grid, room: { kind: ChamberKind; cells: readonly number[] }, box: Box): void {
  const line = floorLine(grid, room.cells);
  c.lineCap = "round";
  for (const { x, y, left, right } of line) {
    if (x < box.x0 - 1 || x > box.x1 || y < box.y0 - 1 || y > box.y1 + 1) continue;
    const s = (k: number) => scatter(x, y, k);
    const ground = y + 0.92;
    switch (room.kind) {
      case "nursery":
      case "queen": {
        // 섬유를 엮은 깔개
        const colors = room.kind === "nursery" ? ["#e9d3a4", "#cfae74", "#f4e6c4"] : ["#c98f4e", "#a66d35", "#e6b672"];
        for (let k = 0; k < 9; k++) {
          c.strokeStyle = colors[k % 3]!;
          c.lineWidth = 0.055 + s(k) * 0.04;
          const x0 = Math.max(left + 0.15, x + s(k + 10) - 0.2);
          const x1 = Math.min(right - 0.15, x0 + 1 + s(k + 40) * 0.4);
          const y0 = ground - s(k + 20) * 0.34;
          c.beginPath();
          c.moveTo(x0, y0);
          c.quadraticCurveTo((x0 + x1) / 2, y0 - 0.22 * s(k + 30), x1, y0 + (s(k + 50) - 0.5) * 0.22);
          c.stroke();
        }
        break;
      }
      case "storage": {
        for (let k = 0; k < 3; k++) {
          const px = x + s(k);
          const py = ground - s(k + 10) * 0.12;
          if (s(k + 20) < 0.5) {
            // 씨앗 껍질
            c.fillStyle = ["#6d3f1c", "#8a5427"][k % 2]!;
            c.beginPath();
            c.arc(px, py, 0.13 + s(k + 30) * 0.08, Math.PI, 0);
            c.fill();
          } else if (s(k + 20) < 0.72) {
            c.fillStyle = "#7c9a3c";
            c.beginPath();
            c.ellipse(px, py, 0.26, 0.09, s(k + 40) - 0.5, 0, 7);
            c.fill();
          }
        }
        break;
      }
      case "rest": {
        // 둥근 이끼 방석
        if ((x - left) % 2 || x + 1.9 > right) break;
        const mx = x + 1;
        const tall = 0.34 + s(1) * 0.16;
        c.fillStyle = "#2c2a1480";
        c.beginPath();
        c.ellipse(mx, ground + 0.03, 1, 0.13, 0, 0, 7);
        c.fill();
        const g = c.createLinearGradient(0, ground - tall, 0, ground);
        g.addColorStop(0, "#b3b672");
        g.addColorStop(0.5, "#858849");
        g.addColorStop(1, "#55582c");
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(mx, ground, 0.95, tall, 0, Math.PI, 0);
        c.fill();
        for (let k = 0; k < 12; k++) {
          const a = Math.PI + (Math.PI * (k + 0.5)) / 12;
          c.fillStyle = k % 2 ? "#c3c684" : "#9a9d5c";
          c.beginPath();
          c.arc(mx + Math.cos(a) * (0.55 + s(k + 5) * 0.32), ground + Math.sin(a) * tall * (0.5 + s(k + 20) * 0.45), 0.075, 0, 7);
          c.fill();
        }
        break;
      }
      case "waste": {
        for (let k = 0; k < 4; k++) {
          c.fillStyle = ["#8a7a5c", "#5e6b4a", "#4d3a2c"][k % 3]!;
          c.beginPath();
          c.ellipse(x + s(k), ground - s(k + 10) * 0.25, 0.2 + s(k + 20) * 0.12, 0.12, s(k + 30) * 3, 0, 7);
          c.fill();
        }
        // 곰팡이
        for (let k = 0; k < 2; k++) {
          const px = x + s(k + 40);
          const py = ground - 0.15 - s(k + 50) * 0.5;
          const r = 0.12 + s(k + 60) * 0.08;
          c.fillStyle = "#a9b77a99";
          for (let j = 0; j < 5; j++) {
            c.beginPath();
            c.arc(px + Math.cos(j * 1.3) * r * 0.7, py + Math.sin(j * 1.3) * r * 0.6, r * 0.6, 0, 7);
            c.fill();
          }
          c.fillStyle = "#d4deab";
          c.beginPath();
          c.arc(px - r * 0.2, py - r * 0.3, r * 0.3, 0, 7);
          c.fill();
        }
        break;
      }
    }
  }
}
