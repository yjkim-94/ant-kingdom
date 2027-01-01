import { Container, Graphics, Sprite, Texture } from "pixi.js";
import type { Colony } from "../sim/colony";
import type { Grid } from "../sim/world/grid";
import { scatter } from "./scenery";

type Ctx = CanvasRenderingContext2D;
const S = 32; // 한 칸의 픽셀 수

/** 하늘과 풀, 들꽃, 흙더미와 굴 입구 */
export class SurfaceView {
  /** 지형 뒤의 풍경 */
  readonly back: Sprite;
  /** 지형 앞의 흙더미 */
  readonly mound: Sprite;
  /** 흙더미 앞의 풀 */
  readonly front: Sprite;
  /** 겨울의 눈. 풀과 흙더미 앞에 그린다 */
  readonly snow = new Container();
  private readonly flakes: Graphics[] = [];
  private cold = 0;
  private readonly moundCtx: Ctx;
  private readonly frontCtx: Ctx;
  private readonly H: number;
  private holes = "";
  private piled = "";
  private drawnAt = 0;

  constructor(
    private readonly grid: Grid,
    private readonly colony: Colony,
  ) {
    this.H = grid.surfaceY + 2;
    const back = this.layer();
    this.drawBack(back.c);
    this.back = back.s;
    const mound = this.layer();
    this.mound = mound.s;
    this.moundCtx = mound.c;
    const front = this.layer();
    this.front = front.s;
    this.frontCtx = front.c;
    const cover = this.layer();
    this.drawSnow(cover.c);
    this.snow.addChild(cover.s);
    for (let k = 0; k < 90; k++) {
      const r = 0.06 + scatter(k, 60) * 0.11;
      this.flakes.push(this.snow.addChild(new Graphics().circle(0, 0, r).fill({ color: 0xffffff, alpha: 0.9 })));
    }
    this.snow.alpha = 0;
    this.update(1e9);
  }

  /** 계절을 서서히 바꾸고 눈송이를 움직인다. */
  weather(winter: boolean, pictureMs: number): void {
    this.cold += ((winter ? 1 : 0) - this.cold) * 0.02;
    this.snow.alpha = this.cold < 0.01 ? 0 : this.cold;
    this.snow.visible = this.snow.alpha > 0;
    if (!this.snow.visible) return;
    const w = this.grid.width;
    const floor = this.grid.surfaceY;
    this.flakes.forEach((f, k) => {
      const t = pictureMs / 1000;
      f.y = ((scatter(k, 61) * 12 + t * (0.9 + scatter(k, 62) * 0.9)) % (floor + 2)) - 2;
      f.x = (((scatter(k, 63) * w + Math.sin(t * 0.7 + k) * 0.8 + t * 0.35) % w) + w) % w;
    });
  }

  private drawSnow(c: Ctx): void {
    const { grid } = this;
    const y = grid.surfaceY;
    // 차가운 하늘빛
    const g = c.createLinearGradient(0, 0, 0, y);
    g.addColorStop(0, "#8fa9c2d0");
    g.addColorStop(1, "#dfeaf3b0");
    c.fillStyle = g;
    c.fillRect(0, 0, grid.width, y);
    // 지표에 쌓인 눈
    for (const [color, lift, seed] of [["#b9cbdc", 0.02, 64], ["#f4f9fd", 0.16, 65]] as const) {
      c.fillStyle = color;
      for (let i = 0; i < 260; i++) {
        const x = (i / 260) * grid.width;
        c.beginPath();
        c.ellipse(x, y + 0.34 - lift, 0.62, 0.3 + scatter(i, seed) * 0.34, 0, 0, 7);
        c.fill();
      }
    }
  }

  /** 입구가 뚫리거나 흙이 쌓이면 다시 그린다. 흙은 자주 쌓이므로 0.6초에 한 번만 본다. */
  update(now: number): void {
    if (now - this.drawnAt < 600) return;
    this.drawnAt = now >= 1e9 ? 0 : now;
    const w = this.grid.width;
    const row = this.grid.surfaceY * w;
    const holes = this.grid.dug.slice(row, row + w).join("");
    if (holes !== this.holes) {
      this.holes = holes;
      this.frontCtx.clearRect(0, 0, w, this.H);
      this.drawFront(this.frontCtx);
      this.front.texture.source.update();
    }
    const piled = `${this.colony.mound.join()}|${this.colony.rooms.mouth}`;
    if (piled !== this.piled) {
      this.piled = piled;
      this.moundCtx.clearRect(0, 0, w, this.H);
      this.drawMound(this.moundCtx);
      this.mound.texture.source.update();
    }
  }

  private layer(): { s: Sprite; c: Ctx } {
    const canvas = document.createElement("canvas");
    canvas.width = this.grid.width * S;
    canvas.height = this.H * S;
    const c = canvas.getContext("2d")!;
    c.scale(S, S);
    const s = new Sprite(Texture.from(canvas, true));
    s.setSize(this.grid.width, this.H);
    return { s, c };
  }
  private hole(x: number): boolean {
    const { grid } = this;
    return grid.dug[grid.index(Math.min(grid.width - 1, Math.max(0, Math.floor(x))), grid.surfaceY)] === 1;
  }

  private blades(c: Ctx, count: number, base: number, tall: number, colors: readonly string[], seed: number, skip?: (x: number) => boolean): void {
    const w = this.grid.width;
    for (let i = 0; i < count; i++) {
      const r = (k: number) => scatter(i, seed, k);
      const x = ((i + r(1) * 1.6 - 0.3) / count) * w;
      if (skip?.(x)) continue;
      // 무리마다 키가 달라 같은 풀이 줄지어 보이지 않는다.
      const clump = 0.6 + 0.55 * scatter(Math.floor(x / 2.3), seed, 9) + 0.25 * scatter(Math.floor(x / 7), seed, 8);
      const h = tall * (0.4 + r(2) * 0.75) * clump;
      const lean = (r(3) - 0.5) * h * 1.1;
      const wide = 0.07 + r(4) * 0.09;
      c.beginPath();
      c.moveTo(x - wide, base);
      c.quadraticCurveTo(x + lean * 0.15 - wide * 0.5, base - h * 0.6, x + lean, base - h);
      c.quadraticCurveTo(x + lean * 0.15 + wide, base - h * 0.5, x + wide, base);
      c.fillStyle = colors[Math.floor(r(5) * colors.length)]!;
      c.fill();
    }
  }

  private drawBack(c: Ctx): void {
    const { grid } = this;
    const w = grid.width;
    const y = grid.surfaceY;
    const g = c.createLinearGradient(0, 0, 0, y);
    g.addColorStop(0, "#9fd0d8");
    g.addColorStop(0.45, "#d3eccb");
    g.addColorStop(1, "#8fb65a");
    c.fillStyle = g;
    c.fillRect(0, 0, w, this.H);
    // 먼 숲의 흐린 덩어리와 빛내림
    for (let i = 0; i < 46; i++) {
      c.fillStyle = i % 2 ? "#a9cf9a55" : "#bcdcae55";
      c.beginPath();
      c.ellipse((i / 45) * w, y - 1.2, 1.8 + scatter(i, 1) * 2.4, 2.4 + scatter(i, 2) * 3.6, 0, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 7; i++) {
      const x = (i + scatter(i, 3)) * (w / 7);
      const ray = c.createLinearGradient(x, 0, x - 2, y);
      ray.addColorStop(0, "#fffbe04d");
      ray.addColorStop(1, "#fffbe000");
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 2.2, 0);
      c.lineTo(x - 0.8, y);
      c.lineTo(x - 4, y);
      c.fill();
    }
    this.blades(c, 420, y, 5, ["#a9d086", "#97c379", "#bcdc9c", "#8cba6d"], 11);
    this.blades(c, 380, y + 0.2, 3.4, ["#6ba048", "#7db556", "#5b903d", "#88bf60"], 12);
    this.decorate(c);
    this.blades(c, 420, y + 0.4, 1.9, ["#4f8436", "#5f9a41", "#437530", "#6fac4b"], 13);
    c.fillStyle = "#5d3f25";
    c.fillRect(0, y + 0.15, w, 2);
  }

  /** 들꽃, 토끼풀, 돌, 그루터기. 먹이터와 처음 입구 자리는 비운다. */
  private decorate(c: Ctx): void {
    const { grid, colony } = this;
    const y = grid.surfaceY + 0.1;
    const busy = (x: number) => Math.abs(x - colony.world.start.x) < 9 || colony.foods.some((f) => Math.abs(f.x - x) < 3);
    for (let k = 0, x = 3; x < grid.width - 3; k++, x += 4 + scatter(k, 20) * 4.5) {
      if (busy(x)) continue;
      const kind = Math.floor(scatter(k, 21) * 5);
      const s = (n: number) => scatter(k, 22, n);
      if (kind <= 1) {
        // 민들레 또는 푸른 들꽃
        for (let j = 0; j < 2 + Math.floor(s(1) * 2); j++) {
          const fx = x + (j - 0.8) * 0.9;
          const fy = y - 2.6 - s(j + 2) * 1.9;
          c.strokeStyle = "#5a8f3a";
          c.lineWidth = 0.11;
          c.beginPath();
          c.moveTo(x + j * 0.2, y);
          c.quadraticCurveTo(x + j * 0.2, y - 1.6, fx, fy);
          c.stroke();
          const r = 0.5 + s(j + 6) * 0.2;
          for (let p = 0; p < 14; p++) {
            const a = (p / 14) * Math.PI * 2;
            c.fillStyle = kind ? (p % 2 ? "#a9b2ec" : "#8b95de") : p % 2 ? "#ffd23c" : "#f5b81e";
            c.beginPath();
            c.ellipse(fx + Math.cos(a) * r * 0.55, fy + Math.sin(a) * r * 0.42, r * 0.5, r * 0.17, a, 0, 7);
            c.fill();
          }
          c.fillStyle = kind ? "#f3e27a" : "#e09a12";
          c.beginPath();
          c.ellipse(fx, fy, r * 0.32, r * 0.25, 0, 0, 7);
          c.fill();
        }
      } else if (kind === 2) {
        for (let j = 0; j < 5; j++) {
          const cx = x + (s(j + 10) - 0.5) * 2.6;
          const cy = y - 0.5 - s(j + 20) * 1.3;
          c.strokeStyle = "#4b7d35";
          c.lineWidth = 0.07;
          c.beginPath();
          c.moveTo(cx, y);
          c.lineTo(cx, cy);
          c.stroke();
          for (let p = 0; p < 3; p++) {
            const a = -Math.PI / 2 + (p - 1) * 1.9;
            c.fillStyle = p === 1 ? "#7fc05a" : "#67a947";
            c.beginPath();
            c.ellipse(cx + Math.cos(a) * 0.24, cy + Math.sin(a) * 0.18, 0.27, 0.2, a, 0, 7);
            c.fill();
          }
        }
      } else if (kind === 3) {
        const r = 0.9 + s(1) * 0.8;
        const g = c.createLinearGradient(x - r, y - r, x + r, y);
        g.addColorStop(0, "#c3c1b6");
        g.addColorStop(0.5, "#8f8d84");
        g.addColorStop(1, "#55534d");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - r, y + 0.2);
        c.quadraticCurveTo(x - r * 1.05, y - r * 0.6, x - r * 0.35, y - r * 0.85);
        c.quadraticCurveTo(x + r * 0.6, y - r, x + r * 0.95, y - r * 0.25);
        c.lineTo(x + r, y + 0.2);
        c.fill();
        c.fillStyle = "#6f9a46aa";
        c.beginPath();
        c.ellipse(x - r * 0.3, y - r * 0.72, r * 0.45, r * 0.13, -0.15, 0, 7);
        c.fill();
      } else if (s(3) < 0.5 && (x < 16 || x > grid.width - 16)) {
        // 나무 밑동
        const g = c.createLinearGradient(x - 2.4, 0, x + 2.4, 0);
        g.addColorStop(0, "#8f6a45");
        g.addColorStop(0.4, "#6e4d30");
        g.addColorStop(1, "#452d1a");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - 3.6, y + 0.3);
        c.quadraticCurveTo(x - 1.9, y - 1.2, x - 1.8, y - 8.5);
        c.lineTo(x + 1.8, y - 8.5);
        c.quadraticCurveTo(x + 1.9, y - 1.2, x + 3.8, y + 0.3);
        c.fill();
        c.strokeStyle = "#3a2514aa";
        c.lineWidth = 0.1;
        for (let j = 0; j < 7; j++) {
          const bx = x - 1.5 + j * 0.5;
          c.beginPath();
          c.moveTo(bx, y - 8.5);
          c.bezierCurveTo(bx + 0.2, y - 5, bx - 0.25, y - 3, bx * 1 + (j - 3) * 0.35, y);
          c.stroke();
        }
      }
    }
  }

  private drawFront(c: Ctx): void {
    const y = this.grid.surfaceY;
    const hole = (x: number) => this.hole(x);
    for (let i = 0; i < 300; i++) {
      const x = (i / 300) * this.grid.width;
      if (hole(x)) continue;
      c.fillStyle = ["#4a7a30", "#3f6c29", "#568a38"][i % 3]!;
      c.beginPath();
      c.ellipse(x, y + 0.32, 0.45, 0.26 + scatter(i, 30) * 0.28, 0, 0, 7);
      c.fill();
    }
    this.blades(c, 330, y + 0.5, 1.15, ["#6fab47", "#5c9239", "#86c05b", "#4d8232"], 14, hole);
  }

  private drawMound(c: Ctx): void {
    const { colony, grid } = this;
    const floor = grid.surfaceY + 0.35;
    const { mouth } = colony.rooms;
    const gate = mouth < 0 ? -99 : (mouth % grid.width) + 0.5;
    const raw = (x: number) => colony.mound[x] ?? 0;
    const pile = (x: number) => 0.4 * Math.sqrt(0.1 * raw(x - 2) + 0.22 * raw(x - 1) + 0.36 * raw(x) + 0.22 * raw(x + 1) + 0.1 * raw(x + 2));
    // 입구 둘레는 낮은 테두리로 두 더미를 잇는다.
    const total = colony.mound.reduce((a, b) => a + b, 0);
    const lip = Math.min(1.5, 0.25 * Math.sqrt(total / 8));
    const height = (x: number) => Math.max(pile(x), Math.abs(x + 0.5 - gate) < 5 ? lip * (1 - (Math.abs(x + 0.5 - gate) / 5) ** 2) : 0);
    for (let x = 0; x < grid.width; x++) {
      if (height(x) < 0.12) continue;
      let end = x;
      while (end < grid.width && height(end) >= 0.12) end++;
      const outline = () => {
        c.beginPath();
        c.moveTo(x - 1, floor + 0.2);
        for (let k = x; k < end; k++) {
          const top = (j: number) => floor - height(j) * (0.94 + 0.12 * scatter(j, 40));
          const next = k + 1 < end ? (top(k) + top(k + 1)) / 2 : floor;
          c.quadraticCurveTo(k + 0.5, top(k), k + 1, next);
        }
        c.lineTo(end + 1, floor + 0.2);
        c.closePath();
      };
      const tall = Math.max(...Array.from({ length: end - x }, (_, k) => height(x + k)));
      outline();
      const g = c.createLinearGradient(x, floor - tall, x + (end - x) * 0.55, floor + 0.4);
      g.addColorStop(0, "#bb8654");
      g.addColorStop(0.45, "#8f5f3a");
      g.addColorStop(1, "#54351f");
      c.fillStyle = g;
      c.fill();
      c.save();
      c.clip();
      // 흙 알갱이: 위쪽은 밝게, 아래로 갈수록 어둡게
      for (let k = 0; k < (end - x) * tall * 16; k++) {
        const px = x + scatter(k, x, 41) * (end - x);
        const h = height(Math.floor(px));
        const up = scatter(k, x, 42);
        const r = 0.05 + scatter(k, x, 43) ** 2 * 0.15;
        const py = floor - up * h;
        c.fillStyle = "#2f1c1066";
        c.beginPath();
        c.ellipse(px + 0.02, py + r * 0.6, r * 1.1, r * 0.7, 0, 0, 7);
        c.fill();
        c.fillStyle = ["#a8764a", "#7b5030", "#c5935f", "#694326"][Math.floor(scatter(k, x, 44) * 4)]!;
        c.beginPath();
        c.ellipse(px, py, r, r * 0.8, 0, 0, 7);
        c.fill();
      }
      c.restore();
      outline();
      c.strokeStyle = "#3a2312";
      c.lineWidth = 0.07;
      c.stroke();
      x = end;
    }
    if (gate > 0 && lip > 0.3) {
      // 입구 그늘
      const ry = Math.min(1.25, lip * 0.85);
      const g = c.createRadialGradient(gate, floor, 0.1, gate, floor - ry * 0.3, 2);
      g.addColorStop(0, "#120905");
      g.addColorStop(0.75, "#25140c");
      g.addColorStop(1, "#4a2d19");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(gate, floor + 0.1, 1.7, ry, 0, Math.PI, 0);
      c.fill();
      c.strokeStyle = "#d09a63";
      c.lineWidth = 0.1;
      c.beginPath();
      c.ellipse(gate, floor + 0.1, 1.75, ry + 0.05, 0, Math.PI * 1.05, Math.PI * 1.95);
      c.stroke();
    }
  }
}
