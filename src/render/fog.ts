import { Sprite, Texture } from "pixi.js";
import type { Grid } from "../sim/world/grid";
import { NOISE, noise, smooth, smoothNoise, splineWeights } from "./field";
import { scatter } from "./scenery";

const T = 8;
const WEIGHTS = splineWeights(T);

/**
 * 미탐험 지역을 덮는 안개. 무엇이 묻혀 있는지는 비치지 않지만,
 * 비어 보이지 않도록 흙먼지 결과 흐릿한 돌·뼈 그림자를 얹는다(실제 배치와 무관하다).
 */
export class FogView {
  readonly view: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly texture: Texture;
  /** 작게 남은 미탐험 조각과 그 둘레 */
  private small: Uint8Array;
  private readonly shapes: { x: number; y: number; r: number; kind: number; turn: number }[] = [];

  constructor(private readonly grid: Grid) {
    const canvas = document.createElement("canvas");
    canvas.width = grid.width * T;
    canvas.height = grid.height * T;
    this.ctx = canvas.getContext("2d")!;
    this.image = this.ctx.createImageData(canvas.width, canvas.height);
    for (let y = grid.surfaceY + 5; y < grid.height - 2; y += 7)
      for (let x = 4; x < grid.width - 3; x += 9) {
        if (scatter(x, y, 70) > 0.72) continue;
        this.shapes.push({
          x: x + scatter(x, y, 71) * 6,
          y: y + scatter(x, y, 72) * 4,
          r: 0.7 + scatter(x, y, 73) * 1.5,
          kind: Math.floor(scatter(x, y, 74) * 4),
          turn: scatter(x, y, 75) * 3,
        });
      }
    this.small = this.findSmall();
    this.paint(0, 0, grid.width, grid.height);
    this.texture = Texture.from(canvas, true);
    this.view = new Sprite(this.texture);
    this.view.setSize(grid.width, grid.height);
  }

  /** 밝혀진 범위(셀)만 다시 계산한다. */
  update(x0: number, y0: number, x1: number, y1: number): void {
    const { width, height } = this.grid;
    const before = this.small;
    this.small = this.findSmall();
    let [a, b, c, d] = [x0 - 4, y0 - 4, x1 + 5, y1 + 5];
    for (let i = 0; i < before.length; i++) {
      if (before[i] === this.small[i]) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      [a, b, c, d] = [Math.min(a, x), Math.min(b, y), Math.max(c, x + 1), Math.max(d, y + 1)];
    }
    this.paint(Math.max(0, a), Math.max(0, b), Math.min(width, c), Math.min(height, d));
    this.texture.source.update();
  }

  private smallAt(x: number, y: number): number {
    const { width, height } = this.grid;
    const x0 = Math.min(width - 2, Math.max(0, Math.floor(x)));
    const y0 = Math.min(height - 2, Math.max(0, Math.floor(y)));
    const u = Math.min(1, Math.max(0, x - x0));
    const v = Math.min(1, Math.max(0, y - y0));
    const i = y0 * width + x0;
    const s = this.small;
    return (s[i]! * (1 - u) + s[i + 1]! * u) * (1 - v) + (s[i + width]! * (1 - u) + s[i + width + 1]! * u) * v;
  }

  private findSmall(): Uint8Array {
    const { grid } = this;
    const w = grid.width;
    const out = new Uint8Array(grid.explored.length);
    const seen = grid.explored.slice();
    for (let i = 0; i < seen.length; i++) {
      if (seen[i]) continue;
      const group = [i];
      seen[i] = 1;
      for (const k of group)
        for (const j of [k % w ? k - 1 : -1, (k + 1) % w ? k + 1 : -1, k - w, k + w])
          if (j >= 0 && j < seen.length && !seen[j]) {
            seen[j] = 1;
            group.push(j);
          }
      const edge = group.some((k) => k % w === 0 || k % w === w - 1 || k < w || k >= seen.length - w);
      if (group.length < 26 && !edge) for (const k of group) for (const j of [k, k - 1, k + 1, k - w, k + w]) if (j >= 0 && j < out.length) out[j] = 1;
    }
    return out;
  }

  private paint(x0: number, y0: number, x1: number, y1: number): void {
    const { grid, image, ctx } = this;
    const W = grid.width * T;
    const seen = (x: number, y: number) =>
      grid.explored[grid.index(Math.min(grid.width - 1, Math.max(0, x)), Math.min(grid.height - 1, Math.max(0, y)))]!;
    const at = (x: number, y: number) => noise[(((y % NOISE) + NOISE) % NOISE) * NOISE + (((x % NOISE) + NOISE) % NOISE)]!;
    for (let py = y0 * T; py < y1 * T; py++) {
      const wy = py / T;
      const sky = smooth((grid.surfaceY + 0.3 - wy) / 0.9);
      for (let px = x0 * T; px < x1 * T; px++) {
        // 큰 결로 경계를 흔들어 직각 모서리를 없앤다. 밝힌 칸 쪽으로는 거의 침범하지 않는다.
        const big = smoothNoise(px / 3, py / 3) - 0.5;
        const sx = Math.round(px + big * 1.6 * T);
        const sy = Math.round(py + (smoothNoise(px / 3 + 97, py / 3 + 31) - 0.5) * 1.6 * T);
        const u = WEIGHTS[((sx % T) + T) % T]!;
        const v = WEIGHTS[((sy % T) + T) % T]!;
        const cx = Math.floor(sx / T) + u.from;
        const cy = Math.floor(sy / T) + v.from;
        let f = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) f += seen(cx + i, cy + j) * u.w[i]! * v.w[j]!;
        const n = at(px, py);
        const cloud = smoothNoise(px / 5, py / 5);
        const o = (py * W + px) * 4;
        const cover = smooth((0.8 - f) / 0.72);
        const earth = 0.55 + cloud * 0.75 + (n - 0.5) * 0.25;
        // 밝힌 땅에 둘러싸인 작은 조각은 구멍처럼 보이지 않게 흙빛으로 칠한다.
const lone = 1 + 0.55 * this.smallAt(px / T - 0.5, py / T - 0.5);
        image.data[o] = 40 * earth * lone * (1 - sky) + 196 * sky;
        image.data[o + 1] = 28 * earth * lone * (1 - sky) + 214 * sky;
        image.data[o + 2] = 21 * earth * lone * (1 - sky) + 178 * sky;
        image.data[o + 3] = 255 * cover * (1 - sky + 0.62 * sky);
      }
    }
    ctx.putImageData(image, 0, 0, x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T);

    // 안개가 있는 곳에만 얹힌다.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 * T, y0 * T, (x1 - x0) * T, (y1 - y0) * T);
    ctx.clip();
    ctx.globalCompositeOperation = "source-atop";
    ctx.scale(T, T);
    for (const s of this.shapes) {
      if (s.x + 3 < x0 || s.x - 3 > x1 || s.y + 3 < y0 || s.y - 3 > y1) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.turn);
      ctx.fillStyle = ctx.strokeStyle = "#6b523e38";
      if (s.kind < 3) {
        ctx.beginPath();
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const d = s.r * (0.8 + 0.35 * scatter(s.x + k, s.y, 76));
          ctx[k ? "lineTo" : "moveTo"](Math.cos(a) * d, Math.sin(a) * d * 0.7);
        }
        ctx.fill();
      } else {
        // 작은 뼈
        ctx.lineWidth = 0.32;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-1, 0);
        ctx.lineTo(1, 0);
        ctx.stroke();
        for (const [bx, by] of [[-1.1, -0.25], [-1.1, 0.25], [1.1, -0.25], [1.1, 0.25]] as const) {
          ctx.beginPath();
          ctx.arc(bx, by, 0.28, 0, 7);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
