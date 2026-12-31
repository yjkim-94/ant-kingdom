import { Sprite, Texture } from "pixi.js";
import type { Grid } from "../sim/world/grid";
import { NOISE, noise, splineWeights } from "./field";

const T = 4; // 안개는 흐릿하므로 한 칸에 4픽셀이면 충분하다
const WEIGHTS = splineWeights(T);

/** 미탐험 지역을 덮는 안개. 경계는 부드럽게 풀린다. */
export class FogView {
  readonly view: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly texture: Texture;

  constructor(private readonly grid: Grid) {
    const canvas = document.createElement("canvas");
    canvas.width = grid.width * T;
    canvas.height = grid.height * T;
    this.ctx = canvas.getContext("2d")!;
    this.image = this.ctx.createImageData(canvas.width, canvas.height);
    this.paint(0, 0, grid.width, grid.height);
    this.texture = Texture.from(canvas);
    this.view = new Sprite(this.texture);
    this.view.setSize(grid.width, grid.height);
  }

  /** 밝혀진 범위(셀)만 다시 계산한다. */
  update(x0: number, y0: number, x1: number, y1: number): void {
    this.paint(Math.max(0, x0 - 2), Math.max(0, y0 - 2), Math.min(this.grid.width, x1 + 3), Math.min(this.grid.height, y1 + 3));
    this.texture.source.update();
  }

  private paint(x0: number, y0: number, x1: number, y1: number): void {
    const { grid, image } = this;
    const W = grid.width * T;
    const seen = (x: number, y: number) =>
      grid.explored[grid.index(Math.min(grid.width - 1, Math.max(0, x)), Math.min(grid.height - 1, Math.max(0, y)))]!;
    for (let py = y0 * T; py < y1 * T; py++) {
      const v = WEIGHTS[py % T]!;
      const cy = Math.floor(py / T) + v.from;
      for (let px = x0 * T; px < x1 * T; px++) {
        const u = WEIGHTS[px % T]!;
        const cx = Math.floor(px / T) + u.from;
        let f = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) f += seen(cx + i, cy + j) * u.w[i]! * v.w[j]!;
        const n = noise[(py % NOISE) * NOISE + (px % NOISE)]!;
        const mist = 14 + n * 26;
        const o = (py * W + px) * 4;
        image.data[o] = mist * 1.15;
        image.data[o + 1] = mist * 0.95;
        image.data[o + 2] = mist * 0.8;
        // 밝힌 칸은 완전히 투명해야 하므로 경계의 바깥쪽에서만 짙어진다.
        image.data[o + 3] = 250 * Math.min(1, Math.max(0, (0.85 - f) / 0.7 + (n - 0.5) * 0.3 * (f < 0.8 ? 1 : 0)));
      }
    }
    this.ctx.putImageData(image, 0, 0);
  }
}
