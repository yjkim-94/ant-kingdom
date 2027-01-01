import "pixi.js/unsafe-eval";
import { Application, Container, Graphics } from "pixi.js";
import { M0 } from "../config/m0";
import { AntView } from "../render/ants";
import { Camera } from "../render/camera";
import { createGlow } from "../render/glow";
import { ItemsView } from "../render/items";
import { FogView } from "../render/fog";
import { createSurface, TerrainView } from "../render/terrain";
import { ThingsView } from "../render/things";
import type { BuildKind } from "../config/build";
import { RoomLabels } from "../render/labels";
import type { AntInfo, Blueprint, RoomInfo } from "../sim/colony";
import { FixedClock } from "../sim/core/clock";
import type { Game, GameEvent } from "../sim/game";

export type Tool = "look" | "dig" | "erase" | "build";
/** 누른 것의 상세 정보 */
export type Selected = { ant: AntInfo } | { room: RoomInfo } | undefined;
export interface Ghost extends Blueprint {
  kind: BuildKind;
  x: number;
  y: number;
}

/** 게임 하나를 화면에 연결한다. 시뮬레이션은 읽기만 하고, 조작은 명령으로 보낸다. */
export class GameView {
  static async create(host: HTMLElement, game: Game): Promise<GameView> {
    const app = new Application();
    await app.init({
      preference: "webgl",
      resizeTo: host,
      autoDensity: true,
      autoStart: false,
      antialias: false,
      background: "#140d08",
      resolution: Math.min(M0.render.maxResolution, window.devicePixelRatio || 1),
    });
    host.appendChild(app.canvas);
    return new GameView(app, game);
  }

  readonly camera: Camera;
  onEvent?: (e: GameEvent) => void;
  /** 0.25초마다, 그리고 고른 것이 바뀔 때 부른다. */
  onUpdate?: (selected: Selected, ghost: Ghost | undefined) => void;
  private readonly clock = new FixedClock(1000 / M0.tickRate, M0.maxTicksPerFrame);
  private readonly terrain: TerrainView;
  private readonly fog: FogView;
  private readonly ants: AntView;
  private readonly things: ThingsView;
  private readonly items: ItemsView;
  private readonly glow = createGlow(24);
  private readonly labels: RoomLabels;
  private readonly overlay = new Graphics();
  private readonly ring = new Graphics();
  private readonly refreshSurface: () => void;
  private tool: Tool = "look";
  private kind: BuildKind = "storage";
  private spot?: { x: number; y: number };
  private ghost?: Ghost;
  private selected = 0;
  private room = 0;
  private last = 0;
  private reported = 0;
  private raf = 0;

  private constructor(
    private readonly app: Application,
    private readonly game: Game,
  ) {
    const { grid, start } = game.world;
    const stage = new Container();
    app.stage.addChild(stage);
    this.terrain = new TerrainView(game.world);
    this.fog = new FogView(grid);
    this.ants = new AntView();
    this.things = new ThingsView(game.colony);
    this.labels = new RoomLabels(game.colony);
    this.items = new ItemsView(game.colony);
    const { back, front, refresh } = createSurface(grid);
    this.refreshSurface = refresh;
    this.ring.ellipse(0, 0.1, 1.15, 0.75).stroke({ color: 0xfff1c4, width: 0.12 });
    this.ring.visible = false;
    stage.addChild(back, this.terrain.view, front, this.things.back, this.glow, this.items.heaps, this.ring, this.ants.view, this.items.brood, this.fog.view, this.things.marks, this.overlay, this.labels.view);
    this.camera = new Camera(app.canvas, stage, grid.width, grid.height);
    this.camera.onTap = (x, y) => this.tap(x, y);
    this.camera.onPaint = (x, y) => game.send({ type: "mark", x: Math.floor(x), y: Math.floor(y), on: this.tool === "dig" });
    app.renderer.on("resize", this.onResize);
    this.camera.lookAt(start.x, start.y, Math.max(30, Math.min(58, app.canvas.clientWidth / 15)));
    this.raf = requestAnimationFrame(this.loop);
  }

  setTool(tool: Tool, kind?: BuildKind): void {
    this.tool = tool;
    this.camera.painting = tool === "dig" || tool === "erase";
    if (kind) this.kind = kind;
    if (tool !== "build") this.spot = undefined;
    if (tool !== "look") this.deselect();
    this.report();
  }
  /** 보여 준 자리에 짓는다. 자리를 정하지 않았으면 아무 일도 하지 않는다. */
  confirmBuild(): void {
    if (!this.ghost || this.ghost.problem) return;
    const { kind, x, y } = this.ghost;
    this.game.send({ type: "build", kind, x, y });
    this.spot = undefined;
    this.report();
  }
  clearSpot(): void {
    this.spot = undefined;
    this.report();
  }
  setSpeed(speed: number): void {
    this.clock.speed = speed;
  }
  deselect(): void {
    this.selected = 0;
    this.room = 0;
    this.report();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.app.renderer.off("resize", this.onResize);
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  private readonly onResize = () => this.camera.apply();

  private tap(x: number, y: number): void {
    if (this.tool === "build") this.spot = { x: Math.floor(x), y: Math.floor(y) };
    else this.select(x, y);
    this.report();
  }

  /** 이름표, 바로 위의 개미, 방, 근처의 개미 순으로 고른다. */
  private select(x: number, y: number): void {
    const { colony, world } = this.game;
    const { ants } = colony;
    this.selected = 0;
    this.room = this.labels.hit(x, y, this.camera.zoom);
    if (this.room) return;
    let near = Number.POSITIVE_INFINITY;
    let id = 0;
    for (let i = 0; i < ants.count; i++) {
      const d = Math.hypot(ants.x[i]! - x, ants.y[i]! - y);
      if (d < near) {
        near = d;
        id = ants.id[i]!;
      }
    }
    const room = world.grid.inside(Math.floor(x), Math.floor(y)) ? colony.rooms.at(world.grid.index(Math.floor(x), Math.floor(y))) : undefined;
    // 방 안에서는 개미를 정확히 눌러야 개미를 고른다. 밖에서는 손가락 굵기만큼 빗나가도 된다.
    if (near < (room ? 0.9 : Math.max(1.2, 24 / this.camera.zoom))) this.selected = id;
    else if (room) this.room = room.id;
  }

  private report(): void {
    const { colony } = this.game;
    this.reported = performance.now();
    this.ghost = this.spot && { ...colony.blueprint(this.kind, this.spot.x, this.spot.y), kind: this.kind, ...this.spot };
    const ant = this.selected ? colony.inspect(this.selected) : undefined;
    const room = this.room ? colony.inspectRoom(this.room) : undefined;
    this.drawOverlay();
    this.onUpdate?.(ant ? { ant } : room ? { room } : undefined, this.ghost);
  }

  /** 고른 방과 지을 자리를 칠한다. */
  private drawOverlay(): void {
    const { colony, world } = this.game;
    const w = world.grid.width;
    this.overlay.clear();
    const paint = (cells: readonly number[], color: number, alpha: number) => {
      for (const i of cells) this.overlay.rect(i % w, Math.floor(i / w), 1, 1);
      if (cells.length) this.overlay.fill({ color, alpha });
    };
    if (this.ghost) {
      const color = this.ghost.problem ? 0xff5a3c : 0x9be36b;
      paint(this.ghost.path, color, 0.25);
      paint(this.ghost.cells, color, 0.5);
      this.overlay.circle(this.ghost.x + 0.5, this.ghost.y + 0.5, 0.4).fill(color);
    }
    const room = this.room ? colony.rooms.get(this.room) : undefined;
    if (room) paint(room.cells, 0xfff1c4, 0.16);
  }

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const { colony } = this.game;
    const n = this.clock.advance(this.last ? now - this.last : 0);
    this.last = now;
    for (let k = 0; k < n; k++) {
      this.game.step();
      this.ants.onTick(colony.ants);
    }
    if (n === 0) this.game.obey();
    for (const e of this.game.takeEvents()) {
      if (e.type === "dug") {
        const r = (e.x1 - e.x0) / 2;
        const x = e.x0 + r;
        const y = e.y0 + r;
        this.terrain.patch(x, y, x, y);
        if (y === this.game.world.grid.surfaceY) this.refreshSurface();
      }
      if (e.type === "dug" || e.type === "revealed") this.fog.update(e.x0, e.y0, e.x1, e.y1);
      this.onEvent?.(e);
    }
    this.things.update();
    this.items.update();
    this.ants.draw(colony.ants, colony.queen, this.clock.alpha, now);
    this.glow.position.set(colony.queen.x, colony.queen.y - 1.5);
    const i = this.selected ? colony.ants.indexOf(this.selected) : -1;
    this.ring.visible = i >= 0;
    if (i >= 0) this.ring.position.copyFrom(this.ants.at(i));
    if (now - this.reported > 250) {
      this.report();
    }
    this.labels.update(this.camera.zoom);
    this.app.render();
  };
}
