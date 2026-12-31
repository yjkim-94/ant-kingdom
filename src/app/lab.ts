import "pixi.js/unsafe-eval";
import { Application, Container, Sprite, Texture } from "pixi.js";
import { M0 } from "../config/m0";
import { type AntMode, AntView } from "../render/ants";
import { Camera } from "../render/camera";
import { PropsView } from "../render/props";
import { createSurface, TerrainView } from "../render/terrain";
import { Game } from "../sim/game";
import { FixedClock } from "../sim/core/clock";
import { Rng } from "../sim/core/rng";
import { createDemoWorld, type DemoWorld } from "../sim/world/demoWorld";
import { summarize, type Summary } from "./stats";

const SEED = 20;

export interface Live {
  count: number;
  mode: AntMode;
  speed: number;
  fps: number;
  tickMs: number;
  drawMs: number;
  dropped: number;
  patchMs: number;
}
export interface BenchRow extends Summary {
  count: number;
  mode: AntMode;
  speed: number;
}

/** M0 실험실: 시뮬레이션, 그리기, 측정을 연결한다. */
export class Lab {
  static async create(host: HTMLElement, chambers: number): Promise<Lab> {
    const app = new Application();
    await app.init({
      preference: "webgl",
      resizeTo: host,
      autoDensity: true,
      autoStart: false,
      antialias: false,
      background: "#1c110a",
      resolution: Math.min(M0.render.maxResolution, window.devicePixelRatio || 1),
    });
    host.appendChild(app.canvas);
    return new Lab(app, chambers);
  }

  onStats?: (live: Live) => void;
  readonly buildMs: number;
  private readonly world: DemoWorld;
  private readonly clock = new FixedClock(1000 / M0.tickRate, M0.maxTicksPerFrame);
  private readonly terrain: TerrainView;
  private readonly ants: AntView;
  private readonly camera: Camera;
  private game!: Game;
  private count = 0;
  private mode: AntMode = "sheet";
  private last = 0;
  private raf = 0;
  private frames: number[] = [];
  private ticks: number[] = [];
  private draws: number[] = [];
  private lastReport = 0;
  private hidden = false;

  private constructor(
    private readonly app: Application,
    chambers: number,
  ) {
    this.world = createDemoWorld(SEED, chambers);
    const { grid } = this.world;
    const stage = new Container();
    app.stage.addChild(stage);
    this.terrain = new TerrainView(this.world);
    this.buildMs = this.terrain.buildMs;
    const queen = this.world.chambers.find((c) => c.kind === "queen") ?? this.world.start;
    this.ants = new AntView({ x: queen.x, y: queen.y - 0.2 });
    const { back, front } = createSurface(grid);
    stage.addChild(back, this.terrain.view, front, this.glow(queen.x, queen.y - 2, 26), new PropsView(this.world.chambers).view, this.ants.view);
    this.camera = new Camera(app.canvas, stage, grid.width, grid.height);
    this.camera.onTap = (x, y) => this.digAt(Math.floor(x), Math.floor(y));
    app.renderer.on("resize", () => this.camera.apply());
    this.camera.fitWorld();
    this.setAnts(100, "sheet");
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.hidden = true;
      this.last = 0;
    });
    this.raf = requestAnimationFrame(this.loop);
  }

  get renderer(): string {
    const gl = (this.app.renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "WebGL 아님";
  }
  get resolution(): number {
    return this.app.renderer.resolution;
  }

  setAnts(count: number, mode: AntMode): void {
    // 측정에서는 모두가 일하게 해 가장 바쁜 상태를 만든다.
    if (count !== this.count)
      this.game = new Game(this.world, new Rng(SEED + count), 0, undefined, { workers: count, activeShare: 1, foodCapacity: 1e9 });
    this.count = count;
    this.mode = mode;
    this.ants.rebuild(count, mode);
    this.reset();
  }
  setSpeed(speed: number): void {
    this.clock.speed = speed;
    this.reset();
  }

  /** 모든 조건을 같은 화면(월드 전체)에서 차례로 잰다. 화면이 가려지면 중단한다. */
  async bench(onProgress: (text: string) => void): Promise<BenchRow[]> {
    const before = { count: this.count, mode: this.mode, speed: this.clock.speed };
    const { x, y, zoom } = this.camera;
    const cases: [number, AntMode, number][] = [
      ...M0.bench.counts.flatMap((n): [number, AntMode, number][] => [
        [n, "sheet", 1],
        [n, "parts", 1],
      ]),
      [1000, "sheet", 4],
    ];
    const rows: BenchRow[] = [];
    this.hidden = document.hidden;
    this.camera.fitWorld();
    try {
      for (const [i, [count, mode, speed]] of cases.entries()) {
        onProgress(`측정 ${i + 1}/${cases.length}`);
        this.setAnts(count, mode);
        this.setSpeed(speed);
        await wait(M0.bench.warmupMs);
        this.reset();
        await wait(M0.bench.sampleMs);
        if (this.hidden) throw new Error("화면이 가려져 측정을 중단했습니다. 화면을 켠 채 다시 실행하세요.");
        rows.push({ count, mode, speed, ...summarize(this.frames, this.ticks, this.draws, this.clock.dropped) });
      }
    } finally {
      this.setAnts(before.count, before.mode);
      this.setSpeed(before.speed);
      Object.assign(this.camera, { x, y, zoom });
      this.camera.apply();
    }
    return rows;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.app.destroy(true, { children: true });
  }

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const elapsed = this.last ? now - this.last : 0;
    this.last = now;
    if (elapsed > 0) this.frames.push(elapsed);
    const n = this.clock.advance(elapsed);
    for (let k = 0; k < n; k++) {
      const t = performance.now();
      this.game.step();
      this.ticks.push(performance.now() - t);
      this.ants.onTick(this.game.colony.ants);
    }
    const t = performance.now();
    this.game.takeEvents();
    this.ants.draw(this.game.colony.ants, this.clock.alpha, now);
    this.app.render();
    this.draws.push(performance.now() - t);

    if (now - this.lastReport > 500) {
      if (!this.lastReport) this.reset(); // 시작할 때의 준비 시간은 기록에서 뺀다
      this.lastReport = now;
      const s = summarize(this.frames.slice(-60), this.ticks.slice(-40), this.draws.slice(-60), this.clock.dropped);
      this.onStats?.({
        count: this.count,
        mode: this.mode,
        speed: this.clock.speed,
        fps: s.fps,
        tickMs: s.tickMs,
        drawMs: s.drawMs,
        dropped: s.dropped,
        patchMs: this.terrain.lastPatchMs,
      });
      // 오래 켜 두어도 기록이 끝없이 쌓이지 않게 한다. 측정 구간(5초)보다는 길다.
      for (const a of [this.frames, this.ticks, this.draws]) if (a.length > 4000) a.splice(0, 2000);
    }
  };

  private reset(): void {
    this.frames = [];
    this.ticks = [];
    this.draws = [];
    this.clock.dropped = 0;
  }

  /** 손가락 굵기를 고려해 누른 곳 주변의 이어진 흙을 함께 판다. */
  private digAt(x: number, y: number): void {
    let dug = false;
    for (let pass = 0; pass < 3; pass++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if (this.world.grid.dig(x + dx, y + dy)) dug = true;
    if (dug) this.terrain.patch(x - 1, y - 1, x + 1, y + 1);
  }

  private glow(x: number, y: number, size: number): Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const c = canvas.getContext("2d")!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,190,90,.42)");
    g.addColorStop(1, "rgba(255,170,70,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    const s = new Sprite({ texture: Texture.from(canvas), anchor: 0.5, blendMode: "add" });
    s.position.set(x, y);
    s.setSize(size, size * 0.7);
    return s;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
