import { Container, Sprite, Texture } from "pixi.js";
import { M0 } from "../config/m0";
import { type Grid, Terrain } from "../sim/world/grid";
import type { Rock, Root, Water } from "../sim/world/world";
import { NOISE, noise, splineWeights } from "./field";

const T = M0.render.texelsPerCell;
const C = M0.render.chunkCells;
const SIZE = T * C;
/** 부드럽게 만든 굴 값이 이보다 크면 빈 공간으로 그린다. */
const EDGE = 0.42;
const WEIGHTS = splineWeights(T);

const SOIL = [98, 64, 40];
const DEEP = [48, 30, 20];
// 굳기에 따른 색 변화: 무른 흙은 붉고 밝게, 단단한 흙은 회색으로
const SOFT = [26, 10, 0];
const HARD = [-6, 4, 14];
const FLOOR = [158, 106, 62];
const HOLLOW = [58, 34, 20];
const RIM = [196, 142, 86];

interface Chunk {
  cx: number;
  cy: number;
  ctx: CanvasRenderingContext2D;
  texture: Texture;
}

export interface TerrainSource {
  grid: Grid;
  rocks: Rock[];
  roots?: Root[];
  waters?: Water[];
}

/** 지형을 구역별 텍스처로 굽고, 바뀐 구역만 다시 그린다. */
export class TerrainView {
  readonly view = new Container();
  /** 마지막 부분 갱신에 걸린 시간 */
  lastPatchMs = 0;
  readonly buildMs: number;
  private readonly grid: Grid;
  private readonly chunks: Chunk[] = [];
  private readonly image = new ImageData(SIZE, SIZE);
  private readonly rows = new Float32Array(SIZE * (C + 4));
  private readonly hardRows = new Float32Array(SIZE * (C + 4));

  constructor(private readonly source: TerrainSource) {
    this.grid = source.grid;
    const t0 = performance.now();
    for (let cy = 0; cy * C < this.grid.height; cy++)
      for (let cx = 0; cx * C < this.grid.width; cx++) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIZE;
        const chunk = { cx, cy, ctx: canvas.getContext("2d")!, texture: Texture.from(canvas) };
        this.paint(chunk);
        this.chunks.push(chunk);
        const sprite = new Sprite(chunk.texture);
        sprite.position.set(cx * C, cy * C);
        // 구역 경계의 틈을 막기 위해 아주 조금 겹친다.
        sprite.setSize(C + 0.02, C + 0.02);
        this.view.addChild(sprite);
      }
    this.buildMs = performance.now() - t0;
  }

  /** 바뀐 셀의 영향 범위(2칸)에 걸친 구역만 갱신 */
  patch(x0: number, y0: number, x1: number, y1: number): void {
    const t0 = performance.now();
    for (const c of this.chunks) {
      const left = c.cx * C;
      const top = c.cy * C;
      if (x1 + 2 < left || x0 - 2 >= left + C || y1 + 2 < top || y0 - 2 >= top + C) continue;
      this.paint(c);
      c.texture.source.update();
    }
    this.lastPatchMs = performance.now() - t0;
  }

  private open(x: number, y: number): number {
    if (y < this.grid.surfaceY) return 1;
    return this.grid.inside(x, y) && this.grid.dug[this.grid.index(x, y)] ? 1 : 0;
  }

  /** 굳기를 -1(무름)~1(단단함)로 바꾼 값 */
  private hard(x: number, y: number): number {
    const { grid } = this;
    const cx = Math.min(grid.width - 1, Math.max(0, x));
    const cy = Math.min(grid.height - 1, Math.max(grid.surfaceY, y));
    return (grid.hardness[grid.index(cx, cy)]! - 128) / 80;
  }

  private paint({ cx, cy, ctx }: Chunk): void {
    const { grid, rows, hardRows, image } = this;
    const data = image.data;
    for (let r = 0; r < C + 4; r++)
      for (let px = 0; px < SIZE; px++) {
        const { from, w } = WEIGHTS[px % T]!;
        const x = cx * C + Math.floor(px / T) + from;
        const y = cy * C + r - 2;
        rows[r * SIZE + px] =
          this.open(x, y) * w[0]! + this.open(x + 1, y) * w[1]! + this.open(x + 2, y) * w[2]! + this.open(x + 3, y) * w[3]!;
        hardRows[r * SIZE + px] =
          this.hard(x, y) * w[0]! + this.hard(x + 1, y) * w[1]! + this.hard(x + 2, y) * w[2]! + this.hard(x + 3, y) * w[3]!;
      }
    for (let py = 0; py < SIZE; py++) {
      const { from, w, slope: ws } = WEIGHTS[py % T]!;
      const r = (Math.floor(py / T) + from + 2) * SIZE;
      const wy = cy * C + py / T;
      const depth = Math.max(0, (wy - grid.surfaceY) / (grid.height - grid.surfaceY));
      for (let px = 0; px < SIZE; px++) {
        const a = rows[r + px]!;
        const b = rows[r + SIZE + px]!;
        const c = rows[r + 2 * SIZE + px]!;
        const d = rows[r + 3 * SIZE + px]!;
        const tx = cx * SIZE + px;
        const ty = cy * SIZE + py;
        const n = noise[(ty % NOISE) * NOISE + (tx % NOISE)]!;
        const n2 = noise[((ty >> 2) % NOISE) * NOISE + ((tx >> 2) % NOISE)]!;
        const f = a * w[0]! + b * w[1]! + c * w[2]! + d * w[3]! + (n2 - 0.5) * 0.22 + (n - 0.5) * 0.06;
        const slope = 2 * (a * ws[0]! + b * ws[1]! + c * ws[2]! + d * ws[3]!); // 양수면 아래쪽이 열림(천장)
        const o = (py * SIZE + px) * 4;
        let R: number;
        let G: number;
        let B: number;
        if (f > EDGE) {
          if (wy < grid.surfaceY + 0.6) {
            data[o + 3] = 0; // 지표면 위는 배경이 비친다
            continue;
          }
          const m = Math.min(1, Math.max(0, (f - EDGE) / 0.5 - Math.max(0, slope) * 0.35 + (n - 0.5) * 0.35));
          R = HOLLOW[0]! + (FLOOR[0]! - HOLLOW[0]!) * m;
          G = HOLLOW[1]! + (FLOOR[1]! - HOLLOW[1]!) * m;
          B = HOLLOW[2]! + (FLOOR[2]! - HOLLOW[2]!) * m;
        } else {
          const shade = 0.62 + n * 0.45 + n2 * 0.35;
          const hard =
            hardRows[r + px]! * w[0]! + hardRows[r + SIZE + px]! * w[1]! + hardRows[r + 2 * SIZE + px]! * w[2]! + hardRows[r + 3 * SIZE + px]! * w[3]!;
          const tint = hard < 0 ? SOFT : HARD;
          const k = Math.min(1.2, Math.abs(hard)) * (1 - depth * 0.4);
          R = (SOIL[0]! + (DEEP[0]! - SOIL[0]!) * depth + tint[0]! * k) * shade;
          G = (SOIL[1]! + (DEEP[1]! - SOIL[1]!) * depth + tint[1]! * k) * shade;
          B = (SOIL[2]! + (DEEP[2]! - SOIL[2]!) * depth + tint[2]! * k) * shade;
          const rim = Math.max(0, 1 - (EDGE - f) / 0.2) * (slope < 0 ? 0.75 : 0.35);
          R += (RIM[0]! - R) * rim;
          G += (RIM[1]! - G) * rim;
          B += (RIM[2]! - B) * rim;
        }
        data[o] = R;
        data[o + 1] = G;
        data[o + 2] = B;
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.save();
    ctx.scale(T, T);
    ctx.translate(-cx * C, -cy * C);
    const { rocks, roots = [], waters = [] } = this.source;
    for (const water of waters) drawWater(ctx, water);
    for (const root of roots) drawRoot(ctx, root);
    for (const rock of rocks) drawRock(ctx, rock);
    for (let y = cy * C - 1; y <= (cy + 1) * C; y++)
      for (let x = cx * C - 1; x <= (cx + 1) * C; x++)
        if (grid.inside(x, y) && grid.terrain[grid.index(x, y)] === Terrain.Deposit && !grid.dug[grid.index(x, y)]) drawNuggets(ctx, x, y);
    ctx.restore();
  }
}

function drawRock(ctx: CanvasRenderingContext2D, { x, y, r, tilt }: Rock): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(r, r * 0.76);
  const outline: [number, number][] = [[-1, 0.15], [-0.72, -0.62], [-0.1, -0.95], [0.62, -0.72], [1, -0.05], [0.78, 0.62], [0.1, 0.92], [-0.7, 0.72]];
  const mid = (i: number): [number, number] => {
    const [a, b] = outline[i % outline.length]!;
    const [c, d] = outline[(i + 1) % outline.length]!;
    return [(a + c) / 2, (b + d) / 2];
  };
  const path = (s: number, dy = 0) => {
    ctx.beginPath();
    const [mx, my] = mid(0);
    ctx.moveTo(mx * s, my * s + dy);
    for (let i = 1; i <= outline.length; i++) {
      const [a, b] = outline[i % outline.length]!;
      const [c, d] = mid(i);
      ctx.quadraticCurveTo(a * s, b * s + dy, c * s, d * s + dy);
    }
    ctx.closePath();
  };
  path(1.08, 0.08);
  ctx.fillStyle = "#1e120bcc";
  ctx.fill();
  path(1);
  const g = ctx.createLinearGradient(-0.4, -1, 0.4, 1);
  g.addColorStop(0, "#a09a90");
  g.addColorStop(0.45, "#716c66");
  g.addColorStop(1, "#3b3734");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-0.7, -0.45);
  ctx.lineTo(-0.1, -0.2);
  ctx.lineTo(0.55, -0.55);
  ctx.moveTo(-0.1, -0.2);
  ctx.lineTo(0.05, 0.7);
  ctx.strokeStyle = "#2b272455";
  ctx.lineWidth = 0.05;
  ctx.stroke();
  ctx.restore();
}

function drawWater(ctx: CanvasRenderingContext2D, { x, y, rx, ry }: Water): void {
  const oval = (k: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const wobble = k * (1 + 0.05 * Math.sin(a * 3 + x) + 0.03 * Math.sin(a * 5 + y));
      ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * rx * wobble, y + Math.sin(a) * ry * wobble);
    }
    ctx.fillStyle = fill;
    ctx.fill();
  };
  oval(1.2, "#1a110b66");
  oval(1.08, "#1a110bcc");
  const g = ctx.createLinearGradient(0, y - ry, 0, y + ry);
  g.addColorStop(0, "#7fb4bd");
  g.addColorStop(0.16, "#4b8292");
  g.addColorStop(1, "#1d3f4f");
  oval(1, g);
  ctx.strokeStyle = "#cfeef055";
  ctx.lineWidth = 0.09;
  for (const [dx, dy, len] of [[-0.35, -0.45, 0.5], [0.25, -0.2, 0.35], [-0.15, 0.15, 0.3]] as const) {
    ctx.beginPath();
    ctx.moveTo(x + dx * rx, y + dy * ry);
    ctx.lineTo(x + (dx + len) * rx, y + dy * ry);
    ctx.stroke();
  }
}

function drawRoot(ctx: CanvasRenderingContext2D, root: Root): void {
  ctx.lineCap = "round";
  for (const [color, grow, shift] of [["#1e120baa", 0.22, 0.08], ["#7b5735", 0, 0], ["#a98255", -0.3, -0.07]] as const)
    for (let i = 1; i < root.length; i++) {
      const a = root[i - 1]!;
      const b = root[i]!;
      const w = 0.75 * (1 - i / (root.length + 1)) + 0.14 + grow;
      if (w <= 0.05) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x + shift, a.y);
      ctx.lineTo(b.x + shift, b.y);
      ctx.stroke();
      if (grow === 0 && i % 3 === 0) {
        const side = i % 2 ? 1 : -1;
        ctx.lineWidth = 0.13;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(b.x + side * 0.7, b.y + 0.3, b.x + side * 1.2, b.y + 1.3);
        ctx.stroke();
      }
    }
}

/** 매장 자원 한 칸: 호박색 알갱이 */
function drawNuggets(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  for (let k = 0; k < 3; k++) {
    const n = noise[(x * 131 + y * 977 + k * 409) % noise.length]!;
    const m = noise[(x * 577 + y * 211 + k * 797) % noise.length]!;
    const px = x + 0.5 + (n - 0.5) * 1.3;
    const py = y + 0.5 + (m - 0.5) * 1.3;
    const r = 0.2 + n * 0.16;
    ctx.beginPath();
    ctx.ellipse(px + 0.03, py + 0.05, r * 1.25, r, n * 6, 0, 7);
    ctx.fillStyle = "#1e120baa";
    ctx.fill();
    const g = ctx.createRadialGradient(px - r * 0.3, py - r * 0.4, 0, px, py, r * 1.1);
    g.addColorStop(0, "#ffe9a6");
    g.addColorStop(0.45, "#e8a33a");
    g.addColorStop(1, "#8a4c12");
    ctx.beginPath();
    ctx.ellipse(px, py, r * 1.1, r * 0.85, n * 6, 0, 7);
    ctx.fillStyle = g;
    ctx.fill();
  }
}

/** 하늘과 풀. 지표가 뚫리면 refresh로 입구 앞의 풀을 비운다. */
export function createSurface(grid: Grid): { back: Sprite; front: Sprite; refresh: () => void } {
  const S = 20;
  const H = grid.surfaceY + 2;
  const make = (draw: (c: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement("canvas");
    canvas.width = grid.width * S;
    canvas.height = H * S;
    const c = canvas.getContext("2d")!;
    c.scale(S, S);
    draw(c);
    const s = new Sprite(Texture.from(canvas));
    s.setSize(grid.width, H);
    const refresh = () => {
      c.clearRect(0, 0, grid.width, H);
      draw(c);
      s.texture.source.update();
    };
    return { s, refresh };
  };
  const hole = (x: number) => grid.dug[grid.index(Math.min(grid.width - 1, Math.max(0, Math.floor(x))), grid.surfaceY)] === 1;
  const rand = (i: number) => noise[(i * 7919) % noise.length]! * 1.6 - 0.3;
  const blades = (c: CanvasRenderingContext2D, count: number, base: number, tall: number, colors: string[], skip?: (x: number) => boolean) => {
    for (let i = 0; i < count; i++) {
      const x = ((i + rand(i + 3)) / count) * grid.width;
      if (skip?.(x)) continue;
      const h = tall * (0.45 + rand(i * 3 + 11));
      const lean = (rand(i * 5 + 29) - 0.5) * h * 0.9;
      c.beginPath();
      c.moveTo(x - 0.14, base);
      c.quadraticCurveTo(x, base - h * 0.6, x + lean, base - h);
      c.quadraticCurveTo(x + 0.1, base - h * 0.5, x + 0.14, base);
      c.fillStyle = colors[i % colors.length]!;
      c.fill();
    }
  };
  const y = grid.surfaceY;
  const back = make((c) => {
      const g = c.createLinearGradient(0, 0, 0, y);
      g.addColorStop(0, "#a9d6dd");
      g.addColorStop(0.7, "#cfe6b4");
      g.addColorStop(1, "#7fa84a");
      c.fillStyle = g;
      c.fillRect(0, 0, grid.width, H);
      blades(c, 420, y, 5.6, ["#a8cf86", "#93c077", "#b9d998"]);
      blades(c, 360, y + 0.4, 3.2, ["#5f9540", "#6fa548", "#4f8436"]);
      c.fillStyle = "#6b4a2b";
      c.fillRect(0, y + 0.1, grid.width, 2);
  });
  const front = make((c) => {
      c.fillStyle = "#4f7f33";
      for (let i = 0; i < 260; i++) {
        const x = (i / 260) * grid.width;
        if (hole(x)) continue;
        c.beginPath();
        c.ellipse(x, y + 0.35, 0.5, 0.35 + rand(i) * 0.25, 0, 0, 7);
        c.fill();
      }
      blades(c, 210, y + 0.55, 0.9, ["#6da544", "#5a9139", "#83b957"], hole);
  });
  return { back: back.s, front: front.s, refresh: front.refresh };
}
