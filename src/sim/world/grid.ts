export const Terrain = {
  Sky: 0,
  Surface: 1,
  Soil: 2,
  Rock: 3,
  SoftSoil: 4,
  HardSoil: 5,
  Root: 6,
  Water: 7,
  Deposit: 8,
} as const;
export type TerrainType = (typeof Terrain)[keyof typeof Terrain];

/** 셀 하나를 읽기 쉽게 모은 조회용 값. 실제 데이터는 Grid의 배열에 있다. */
export interface TerrainCell {
  x: number;
  y: number;
  terrainType: TerrainType;
  hardness: number;
  moisture: number;
  isExplored: boolean;
  isDug: boolean;
  resourceId?: number;
}

export function isDiggable(t: number): boolean {
  return t === Terrain.Soil || t === Terrain.SoftSoil || t === Terrain.HardSoil || t === Terrain.Deposit;
}

/** 속성별 TypedArray 격자. 셀 번호 = y * width + x */
export class Grid {
  readonly terrain: Uint8Array;
  readonly dug: Uint8Array;
  readonly explored: Uint8Array;
  /** 0(무름)~255(단단함) */
  readonly hardness: Uint8Array;
  readonly moisture: Uint8Array;
  /** 매장 자원 번호. 0은 없음 */
  readonly resource: Uint16Array;
  /** 판 칸을 순서대로 적은 기록. 길찾기가 바뀐 곳만 고치는 데 쓴다. */
  readonly opened: number[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    readonly surfaceY: number,
  ) {
    this.terrain = new Uint8Array(width * height).fill(Terrain.Soil);
    this.dug = new Uint8Array(width * height);
    this.explored = new Uint8Array(width * height);
    this.hardness = new Uint8Array(width * height).fill(128);
    this.moisture = new Uint8Array(width * height);
    this.resource = new Uint16Array(width * height);
    this.terrain.fill(Terrain.Sky, 0, (surfaceY - 1) * width);
    this.terrain.fill(Terrain.Surface, (surfaceY - 1) * width, surfaceY * width);
  }
  index(x: number, y: number): number {
    return y * this.width + x;
  }
  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
  walkable(x: number, y: number): boolean {
    if (!this.inside(x, y)) return false;
    const i = this.index(x, y);
    return this.dug[i] === 1 || this.terrain[i] === Terrain.Surface;
  }
  /** 가장자리 한 칸은 항상 막혀 있다. */
  canCarve(x: number, y: number): boolean {
    if (x < 1 || y < this.surfaceY || x >= this.width - 1 || y >= this.height - 1) return false;
    const i = this.index(x, y);
    return !this.dug[i] && isDiggable(this.terrain[i]!);
  }
  carve(x: number, y: number): boolean {
    if (!this.canCarve(x, y)) return false;
    const i = this.index(x, y);
    this.dug[i] = 1;
    this.opened.push(i);
    return true;
  }
  /** 기존 통로와 맞닿은 흙만 판다. 도달할 수 없는 굴이 생기지 않는다. */
  dig(x: number, y: number): boolean {
    const connected =
      this.walkable(x - 1, y) || this.walkable(x + 1, y) || this.walkable(x, y - 1) || this.walkable(x, y + 1);
    return connected && this.carve(x, y);
  }
  /** 원 안을 탐험한 곳으로 표시한다. */
  reveal(cx: number, cy: number, radius: number): boolean {
    let changed = false;
    for (let y = Math.max(0, Math.ceil(cy - radius)); y <= Math.min(this.height - 1, cy + radius); y++)
      for (let x = Math.max(0, Math.ceil(cx - radius)); x <= Math.min(this.width - 1, cx + radius); x++) {
        const i = this.index(x, y);
        if (this.explored[i] || (x - cx) ** 2 + (y - cy) ** 2 > radius * radius) continue;
        this.explored[i] = 1;
        changed = true;
      }
    return changed;
  }
  cell(x: number, y: number): TerrainCell | undefined {
    if (!this.inside(x, y)) return undefined;
    const i = this.index(x, y);
    return {
      x,
      y,
      terrainType: this.terrain[i] as TerrainType,
      hardness: this.hardness[i]!,
      moisture: this.moisture[i]!,
      isExplored: this.explored[i] === 1,
      isDug: this.dug[i] === 1,
      ...(this.resource[i] ? { resourceId: this.resource[i]! } : {}),
    };
  }
}
