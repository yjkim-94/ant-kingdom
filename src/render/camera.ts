import type { Container } from "pixi.js";

/** 드래그 이동, 핀치·휠 확대. 이동이 거의 없는 짧은 누름은 onTap으로 전달한다. */
export class Camera {
  zoom = 10; // CSS px / 셀
  x: number;
  y: number;
  /** true면 한 손가락 끌기가 화면 이동 대신 onPaint로 전달된다. */
  painting = false;
  onPaint?: (cellX: number, cellY: number) => void;
  onTap?: (cellX: number, cellY: number) => void;
  onChange?: () => void;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private travel = 0;
  private multi = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly world: Container,
    private readonly worldW: number,
    private readonly worldH: number,
  ) {
    this.x = worldW / 2;
    this.y = worldH / 2;
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      if (this.pointers.size === 0) {
        this.travel = 0;
        this.multi = false;
      } else this.multi = true;
      this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    });
    el.addEventListener("pointermove", (e) => this.move(e));
    el.addEventListener("pointerup", (e) => {
      if (this.pointers.delete(e.pointerId) && !this.multi && this.travel < 8) {
        const p = this.toCell(e.offsetX, e.offsetY);
        (this.painting ? this.onPaint : this.onTap)?.(p.x, p.y);
      }
    });
    el.addEventListener("pointercancel", (e) => this.pointers.delete(e.pointerId));
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
  }

  fitWorld(): void {
    this.zoom = 0;
    this.x = this.worldW / 2;
    this.y = this.worldH / 2;
    this.apply();
  }
  lookAt(x: number, y: number, cellsAcross: number): void {
    this.x = x;
    this.y = y;
    this.zoom = this.el.clientWidth / cellsAcross;
    this.apply();
  }
  toCell(px: number, py: number): { x: number; y: number } {
    return {
      x: this.x + (px - this.el.clientWidth / 2) / this.zoom,
      y: this.y + (py - this.el.clientHeight / 2) / this.zoom,
    };
  }

  apply(): void {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    const min = Math.min(w / this.worldW, h / this.worldH);
    this.zoom = Math.min(80, Math.max(min, this.zoom));
    const clamp = (v: number, half: number, size: number) =>
      half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, v));
    this.x = clamp(this.x, w / 2 / this.zoom, this.worldW);
    this.y = clamp(this.y, h / 2 / this.zoom, this.worldH);
    this.world.scale.set(this.zoom);
    this.world.position.set(w / 2 - this.x * this.zoom, h / 2 - this.y * this.zoom);
    this.onChange?.();
  }
  /** 화면에 보이는 범위(셀) */
  get bounds(): { x: number; y: number; w: number; h: number } {
    const w = this.el.clientWidth / this.zoom;
    const h = this.el.clientHeight / this.zoom;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }
  zoomBy(factor: number): void {
    this.zoomAt(this.el.clientWidth / 2, this.el.clientHeight / 2, factor);
  }
  centerOn(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.apply();
  }

  private zoomAt(px: number, py: number, factor: number): void {
    const before = this.toCell(px, py);
    this.zoom *= factor;
    this.apply();
    const after = this.toCell(px, py);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
    this.apply();
  }

  private move(e: PointerEvent): void {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x;
    const dy = e.offsetY - p.y;
    const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const before = Math.hypot(p.x - other.x, p.y - other.y);
      const after = Math.hypot(e.offsetX - other.x, e.offsetY - other.y);
      this.zoomAt((e.offsetX + other.x) / 2, (e.offsetY + other.y) / 2, after / Math.max(1, before));
    }
    if (this.painting && !this.multi) {
      // 두 손가락 확대를 시작하는 순간에 칠하지 않도록 조금 움직인 뒤부터 칠한다.
      if (this.travel >= 8) {
        const steps = Math.ceil(Math.hypot(dx, dy) / this.zoom / 1.5) || 1;
        for (let k = 1; k <= steps; k++) {
          const c = this.toCell(p.x + (dx * k) / steps, p.y + (dy * k) / steps);
          this.onPaint?.(c.x, c.y);
        }
      }
    } else {
      const share = other ? 0.5 : 1;
      this.x -= (dx * share) / this.zoom;
      this.y -= (dy * share) / this.zoom;
      this.apply();
    }
    this.travel += Math.hypot(dx, dy);
    p.x = e.offsetX;
    p.y = e.offsetY;
  }
}
