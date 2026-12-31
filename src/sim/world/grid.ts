export const Terrain = { Sky: 0, Surface: 1, Soil: 2, Rock: 3 } as const;

/** 속성별 TypedArray 격자. 셀 번호 = y * width + x */
export class Grid {
  readonly terrain: Uint8Array;
  readonly dug: Uint8Array;
  /** 지형이 바뀔 때마다 증가. 길찾기 캐시 무효화에 쓴다. */
  version = 0;

  constructor(
    readonly width: number,
    readonly height: number,
    readonly surfaceY: number,
  ) {
    this.terrain = new Uint8Array(width * height).fill(Terrain.Soil);
    this.dug = new Uint8Array(width * height);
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
  carve(x: number, y: number): boolean {
    if (x < 1 || y < this.surfaceY || x >= this.width - 1 || y >= this.height - 1) return false;
    const i = this.index(x, y);
    if (this.terrain[i] !== Terrain.Soil || this.dug[i]) return false;
    this.dug[i] = 1;
    this.version++;
    return true;
  }
  /** 기존 통로와 맞닿은 흙만 판다. 도달할 수 없는 굴이 생기지 않는다. */
  dig(x: number, y: number): boolean {
    const connected =
      this.walkable(x - 1, y) || this.walkable(x + 1, y) || this.walkable(x, y - 1) || this.walkable(x, y + 1);
    return connected && this.carve(x, y);
  }
}
