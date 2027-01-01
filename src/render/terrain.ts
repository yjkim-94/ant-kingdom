import { Container, Sprite, Texture } from "pixi.js";
import { M0 } from "../config/m0";
import type { ChamberKind } from "../config/nest";
import { type Grid, Terrain } from "../sim/world/grid";
import type { Rock, Root, Water } from "../sim/world/world";
import { NOISE, noise, smooth, smoothNoise, splineWeights } from "./field";
import { type Box, drawFurnishing, drawNuggets, drawPebbles, drawRock, drawRoot, drawWater } from "./scenery";

const T = M0.render.texelsPerCell;
const C = M0.render.chunkCells;
const SIZE = T * C;
/** 부드럽게 만든 굴 값이 이보다 크면 빈 공간으로 그린다. */
const EDGE = 0.42;
/** 경계를 섞는 폭. 계단과 점선을 없앤다. */
const SOFT_EDGE = 0.03;
const WEIGHTS = splineWeights(T);
/** 한 칸이 바뀌면 그림이 달라지는 거리(곡선, 벽까지의 거리, 방 색의 번짐) */
const REACH = 5;

type RGB = readonly [number, number, number];
const SOIL: RGB = [104, 66, 41];
const DEEP: RGB = [58, 36, 25];
// 굳기에 따른 색 변화: 무른 흙은 붉고 밝게, 단단한 흙은 회색으로
const SOFT: RGB = [26, 10, 0];
const HARD: RGB = [-8, -3, 3];
const RIM: RGB = [204, 150, 92];
const HOLLOW: RGB = [40, 23, 14];
const FLOOR_LIGHT: RGB = [204, 148, 92];
/** 통로는 어둡게, 방은 밝게 두어 시선이 방에 모이게 한다. */
const TUNNEL: RGB = [122, 80, 50];
const ROOM: Record<ChamberKind, RGB> = {
  queen: [186, 122, 66],
  nursery: [200, 160, 108],
  storage: [160, 100, 48],
  rest: [132, 104, 78],
  waste: [84, 92, 66],
};
/** 지층이 바뀌는 깊이(지표에서 잰 칸 수)와 그 아래의 색 변화 */
const STRATA: readonly { at: number; tint: RGB }[] = [
  { at: 15, tint: [-14, -9, -5] },
  { at: 32, tint: [-8, -6, -3] },
];

export interface RoomLook {
  kind: ChamberKind;
  cells: readonly number[];
}
export interface TerrainSource {
  grid: Grid;
  rocks: Rock[];
  roots?: Root[];
  waters?: Water[];
}

interface Chunk {
  cx: number;
  cy: number;
  ctx: CanvasRenderingContext2D;
  texture: Texture;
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
  private rooms: readonly RoomLook[] = [];
  /** 칸마다의 방 색. 방이 아니면 통로 색 */
  private readonly tone: Float32Array;
  // 가로 방향으로 미리 더해 둔 값: 굴, 굳기, 벽까지의 거리, 색 셋
  private readonly rows = Array.from({ length: 6 }, () => new Float32Array(SIZE * (C + 4)));

  constructor(
    private readonly source: TerrainSource,
    rooms: readonly RoomLook[] = [],
  ) {
    this.grid = source.grid;
    this.tone = new Float32Array(this.grid.dug.length * 3);
    this.rooms = rooms;
    this.paintTones();
    const t0 = performance.now();
    for (let cy = 0; cy * C < this.grid.height; cy++)
      for (let cx = 0; cx * C < this.grid.width; cx++) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = SIZE;
        const chunk = { cx, cy, ctx: canvas.getContext("2d")!, texture: Texture.from(canvas, true) };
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

  /** 방이 생기거나 쓰임이 바뀌면 그 둘레만 다시 그린다. */
  setRooms(rooms: readonly RoomLook[]): void {
    const before = this.tone.slice();
    this.rooms = rooms;
    this.paintTones();
    const w = this.grid.width;
    const dirty = new Set<Chunk>();
    for (let i = 0; i < before.length; i += 3)
      if (before[i] !== this.tone[i] || before[i + 1] !== this.tone[i + 1]) {
        const x = (i / 3) % w;
        const y = Math.floor(i / 3 / w);
        for (const c of this.chunks) if (this.touches(c, x, y, x, y)) dirty.add(c);
      }
    this.redraw(dirty);
  }

  /** 바뀐 셀의 영향 범위에 걸친 구역만 갱신 */
  patch(x0: number, y0: number, x1: number, y1: number): void {
    const t0 = performance.now();
    this.paintTones();
    // 구역 전체가 아니라 바뀐 칸의 둘레만 다시 굽는다.
    const near = { x0: Math.floor(x0) - REACH, y0: Math.floor(y0) - REACH, x1: Math.floor(x1) + REACH + 1, y1: Math.floor(y1) + REACH + 1 };
    for (const c of this.chunks) {
      if (!this.touches(c, x0, y0, x1, y1)) continue;
      this.paint(c, near);
      c.texture.source.update();
    }
    this.lastPatchMs = performance.now() - t0;
  }

  private touches(c: Chunk, x0: number, y0: number, x1: number, y1: number): boolean {
    const left = c.cx * C;
    const top = c.cy * C;
    return x1 + REACH >= left && x0 - REACH < left + C && y1 + REACH >= top && y0 - REACH < top + C;
  }
  private redraw(chunks: Iterable<Chunk>): void {
    for (const c of chunks) {
      this.paint(c);
      c.texture.source.update();
    }
  }

  /** 방의 색을 방 밖으로 세 칸까지 옅게 번지게 해, 가운데 얼룩이 아니라 방 전체로 보이게 한다. */
  private paintTones(): void {
    const { grid, tone } = this;
    const w = grid.width;
    for (let i = 0; i < tone.length; i += 3) tone.set(TUNNEL, i);
    const owner = new Map<number, ChamberKind>();
    for (const { kind, cells } of this.rooms) for (const i of cells) owner.set(i, kind);
    let edge = [...owner];
    for (const [i, kind] of edge) tone.set(ROOM[kind], i * 3);
    for (const share of [1, 0.7, 0.35]) {
      const next: [number, ChamberKind][] = [];
      for (const [i, kind] of edge)
        for (const j of [i + 1, i - 1, i + w, i - w]) {
          if (owner.has(j) || !grid.dug[j]) continue;
          owner.set(j, kind);
          const c = ROOM[kind];
          tone.set([0, 1, 2].map((k) => TUNNEL[k]! + (c[k]! - TUNNEL[k]!) * share), j * 3);
          next.push([j, kind]);
        }
      edge = next;
    }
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
  /** 벽에서 떨어진 정도(0~1). 넓은 방의 가운데일수록 크다. */
  private roomy(x: number, y: number): number {
    if (y < this.grid.surfaceY || !this.open(x, y)) return 0;
    for (let r = 1; r <= 3; r++)
      if (!(this.open(x + r, y) && this.open(x - r, y) && this.open(x, y + r) && this.open(x, y - r))) return (r - 1) / 3;
    return 1;
  }

  /** 구역을 굽는다. part(칸 범위)를 주면 그 안쪽만 굽는다. */
  private paint({ cx, cy, ctx }: Chunk, part?: Box): void {
    const { grid, image } = this;
    const [hole, hardness, roomy, toneR, toneG, toneB] = this.rows as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    const data = image.data;
    const clip = (v: number, origin: number) => Math.min(C, Math.max(0, v - origin));
    const cols = part ? [clip(part.x0, cx * C), clip(part.x1, cx * C)] : [0, C];
    const lines = part ? [clip(part.y0, cy * C), clip(part.y1, cy * C)] : [0, C];
    const [left, right] = [cols[0]! * T, cols[1]! * T];
    const [top, bottom] = [lines[0]! * T, lines[1]! * T];
    if (left >= right || top >= bottom) return;
    for (const row of this.rows) row.fill(0);
    for (let r = lines[0]!; r < lines[1]! + 4; r++) {
      const y = cy * C + r - 2;
      // 칸의 값을 먼저 구해 두고 픽셀로 퍼뜨린다.
      const cells = Array.from({ length: C + 4 }, (_, k) => {
        const x = cx * C + k - 2;
        const o = this.open(x, y);
        const i = grid.inside(x, y) ? grid.index(x, y) * 3 : 0;
        return [o, this.hard(x, y), this.roomy(x, y), this.tone[i]! * o, this.tone[i + 1]! * o, this.tone[i + 2]! * o];
      });
      for (let px = left; px < right; px++) {
        const { from, w } = WEIGHTS[px % T]!;
        const k = Math.floor(px / T) + from + 2;
        const at = r * SIZE + px;
        for (let j = 0; j < 4; j++) {
          const cell = cells[k + j]!;
          const weight = w[j]!;
          hole[at]! += cell[0]! * weight;
          hardness[at]! += cell[1]! * weight;
          roomy[at]! += cell[2]! * weight;
          toneR[at]! += cell[3]! * weight;
          toneG[at]! += cell[4]! * weight;
          toneB[at]! += cell[5]! * weight;
        }
      }
    }

    for (let py = top; py < bottom; py++) {
      const { from, w, slope: ws } = WEIGHTS[py % T]!;
      const r = (Math.floor(py / T) + from + 2) * SIZE;
      const wy = cy * C + py / T;
      const down = wy - grid.surfaceY;
      const depth = Math.max(0, down / (grid.height - grid.surfaceY));
      const ty = cy * SIZE + py;
      for (let px = left; px < right; px++) {
        const mix = (field: Float32Array) =>
          field[r + px]! * w[0]! + field[r + SIZE + px]! * w[1]! + field[r + 2 * SIZE + px]! * w[2]! + field[r + 3 * SIZE + px]! * w[3]!;
        const tx = cx * SIZE + px;
        const n = noise[(ty % NOISE) * NOISE + (tx % NOISE)]!;
        const n2 = smoothNoise(tx / 6, ty / 6);
        const n3 = smoothNoise(tx / 11 + 40, ty / 11);
        const base = mix(hole);
        const f = base + (n2 - 0.5) * 0.24;
        const o = (py * SIZE + px) * 4;
        // 양수면 아래쪽이 열림(천장), 음수면 바닥
        const slope =
          2 * (hole[r + px]! * ws[0]! + hole[r + SIZE + px]! * ws[1]! + hole[r + 2 * SIZE + px]! * ws[2]! + hole[r + 3 * SIZE + px]! * ws[3]!);
        const lean = Math.max(-1, Math.min(1, slope / 0.45));
        const inside = smooth((f - EDGE + SOFT_EDGE) / (2 * SOFT_EDGE));
        let R = 0;
        let G = 0;
        let B = 0;
        let alpha = 1;

        if (inside < 1) {
          const shade = 0.66 + n * 0.34 + n2 * 0.34;
          const hard = mix(hardness);
          const tint = hard < 0 ? SOFT : HARD;
          const k = Math.min(1.2, Math.abs(hard)) * (1 - depth * 0.4);
          R = SOIL[0] + (DEEP[0] - SOIL[0]) * depth + tint[0] * k;
          G = SOIL[1] + (DEEP[1] - SOIL[1]) * depth + tint[1] * k;
          B = SOIL[2] + (DEEP[2] - SOIL[2]) * depth + tint[2] * k;
          for (const { at, tint: t } of STRATA) {
            const line = at + 1.6 * Math.sin((tx / T) * 0.16 + at) + 1.4 * (n3 - 0.5) * 4;
            const below = smooth((down - line) / 0.7 + 0.5);
            // 경계 바로 위에는 얇은 밝은 띠가 비친다.
            const seam = Math.max(0, 1 - Math.abs(down - line + 0.35) / 0.35) * 9;
            R += t[0] * below + seam;
            G += t[1] * below + seam * 0.7;
            B += t[2] * below + seam * 0.4;
          }
          R *= shade;
          G *= shade;
          B *= shade;
          // 굴 바깥쪽 흙: 먼저 그늘, 맨 가장자리에 빛나는 테두리
          const near = Math.max(0, 1 - (EDGE - f) / 0.34);
          const shadow = 1 - 0.28 * near * (1 - near) * 2;
          R *= shadow;
          G *= shadow;
          B *= shadow;
          const rim = Math.max(0, 1 - (EDGE - f) / 0.15) * (0.52 - lean * 0.34);
          R += (RIM[0] - R) * rim;
          G += (RIM[1] - G) * rim;
          B += (RIM[2] - B) * rim;
        }
        if (inside > 0) {
          if (wy < grid.surfaceY + 0.6) alpha = 1 - inside; // 지표면 위는 배경이 비친다
          else {
            const space = Math.max(0.001, base);
            const wide = mix(roomy);
            // 천장 쪽은 더 깊은 그늘, 바닥 쪽은 얕은 그늘
            const m = smooth((f - EDGE) / (0.52 + Math.max(0, lean) * 0.3) - Math.max(0, lean) * 0.2);
            const light = (0.8 + 0.34 * wide) * (0.93 + (n3 - 0.5) * 0.22 + (n - 0.5) * 0.12);
            let r2 = HOLLOW[0] + ((mix(toneR) / space) * light - HOLLOW[0]) * m;
            let g2 = HOLLOW[1] + ((mix(toneG) / space) * light - HOLLOW[1]) * m;
            let b2 = HOLLOW[2] + ((mix(toneB) / space) * light - HOLLOW[2]) * m;
            // 바닥의 밝은 띠: 개미가 딛고 선 면이 보이게 한다
            const ground = Math.max(0, -lean) * Math.max(0, 1 - Math.abs(f - 0.58) / 0.14) * 0.42;
            r2 += (FLOOR_LIGHT[0] - r2) * ground;
            g2 += (FLOOR_LIGHT[1] - g2) * ground;
            b2 += (FLOOR_LIGHT[2] - b2) * ground;
            R += (r2 - R) * inside;
            G += (g2 - G) * inside;
            B += (b2 - B) * inside;
          }
        }
        data[o] = R;
        data[o + 1] = G;
        data[o + 2] = B;
        data[o + 3] = 255 * alpha;
      }
    }
    ctx.putImageData(image, 0, 0, left, top, right - left, bottom - top);

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    ctx.scale(T, T);
    ctx.translate(-cx * C, -cy * C);
    const { rocks, roots = [], waters = [] } = this.source;
    const box = { x0: cx * C + cols[0]! - 2, y0: cy * C + lines[0]! - 2, x1: cx * C + cols[1]! + 2, y1: cy * C + lines[1]! + 2 };
    drawPebbles(ctx, grid, box);
    for (const water of waters) drawWater(ctx, water);
    for (const root of roots) drawRoot(ctx, root);
    for (const room of this.rooms) drawFurnishing(ctx, grid, room, box);
    for (const rock of rocks) if (rock.x + rock.r + 1 > box.x0 && rock.x - rock.r - 1 < box.x1 && rock.y + rock.r + 1 > box.y0 && rock.y - rock.r - 1 < box.y1) drawRock(ctx, rock);
    for (let y = box.y0; y < box.y1; y++)
      for (let x = box.x0; x < box.x1; x++)
        if (grid.inside(x, y) && grid.terrain[grid.index(x, y)] === Terrain.Deposit && !grid.dug[grid.index(x, y)]) drawNuggets(ctx, x, y);
    ctx.restore();
  }
}
