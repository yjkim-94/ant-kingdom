import "pixi.js/unsafe-eval";
import { Application, Container, Graphics } from "pixi.js";
import { M0 } from "../config/m0";
import { AntView } from "../render/ants";
import { Camera } from "../render/camera";
import { GlowView } from "../render/glow";
import { ItemsView } from "../render/items";
import { queenStand } from "../render/field";
import { FogView } from "../render/fog";
import { SurfaceView } from "../render/surface";
import { TerrainView } from "../render/terrain";
import { ThingsView } from "../render/things";
import type { BuildKind } from "../config/build";
import { NameTags } from "../render/nametags";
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
    return new GameView(app, game, host);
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
  private readonly glow: GlowView;
  private readonly surface: SurfaceView;
  private looks = -1;
  /** 새로 파였지만 아직 그리지 않은 칸 */
  private readonly toPaint: { x: number; y: number }[] = [];
  /** 그림의 시간. 일시정지하면 멈춘다. */
  private pictureMs = 0;
  private readonly labels: RoomLabels;
  private readonly tags: NameTags;
  private readonly overlay = new Graphics();
  private readonly ring = new Graphics();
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
    host: HTMLElement,
  ) {
    const { grid } = game.world;
    const stage = new Container();
    app.stage.addChild(stage);
    this.terrain = new TerrainView(game.world, game.colony.rooms.done);
    this.fog = new FogView(grid);
    this.ants = new AntView(grid);
    this.things = new ThingsView(game.colony);
    this.labels = new RoomLabels(game.colony);
    this.tags = new NameTags(game.colony);
    this.items = new ItemsView(game.colony);
    this.surface = new SurfaceView(grid, game.colony);
    this.glow = new GlowView(grid);
    this.ring.ellipse(0, 0.1, 1.15, 0.75).stroke({ color: 0xfff1c4, width: 0.12 });
    this.ring.visible = false;
    // 지도 밖: 위로는 하늘, 아래로는 깊은 땅이 이어진다.
    const beyond = new Graphics().rect(0, -80, grid.width, 80.1).fill(0xa3d2d9).rect(0, grid.height - 0.1, grid.width, 90).fill(0x1d1510);
    stage.addChild(beyond, this.surface.back, this.terrain.view, this.glow.view, this.surface.mound, this.surface.front, this.surface.snow, this.things.back, this.items.heaps, this.ring, this.ants.view, this.items.brood, this.fog.view, this.things.marks, this.overlay, this.labels.view, this.tags.view);
    this.camera = new Camera(app.canvas, stage, grid.width, grid.height);
    this.camera.onTap = (x, y) => this.tap(x, y);
    this.camera.onPaint = (x, y) => game.send({ type: "mark", x: Math.floor(x), y: Math.floor(y), on: this.tool === "dig" });
    app.renderer.on("resize", this.onResize);
    // 창 크기가 그대로여도 상단이 두 줄이 되면 화면 영역이 줄어든다.
    this.watcher.observe(host);
    const { x, y } = queenStand(grid, game.colony.queen);
    this.camera.lookAt(x, y, Math.max(30, Math.min(58, app.canvas.clientWidth / 15)));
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
  /** 그 개미를 고르고 화면 가운데로 옮긴다. */
  follow(id: number): void {
    const i = this.game.colony.ants.indexOf(id);
    if (i < 0) return;
    this.setTool("look");
    this.selected = id;
    this.room = 0;
    const p = this.ants.at(i);
    this.camera.centerOn(p.x, p.y);
    this.report();
  }
  deselect(): void {
    this.selected = 0;
    this.room = 0;
    this.report();
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    // 화면 쪽 함수가 이전 화면을 붙들고 있어, 끊지 않으면 지난 화면이 계속 쌓인다.
    this.onEvent = undefined;
    this.onUpdate = undefined;
    this.watcher.disconnect();
    this.app.renderer.off("resize", this.onResize);
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  private readonly watcher = new ResizeObserver(() => this.app.resize());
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
      const p = this.ants.at(i);
      const d = Math.hypot(p.x - x, p.y - y);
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
    /** 칸 묶음의 바깥 테두리만 한 줄로 */
    const outline = (cells: readonly number[], color: number) => {
      const has = new Set(cells);
      for (const i of cells) {
        const x = i % w;
        const y = Math.floor(i / w);
        if (!has.has(i - w)) this.overlay.moveTo(x, y).lineTo(x + 1, y);
        if (!has.has(i + w)) this.overlay.moveTo(x, y + 1).lineTo(x + 1, y + 1);
        if (!has.has(i - 1)) this.overlay.moveTo(x, y).lineTo(x, y + 1);
        if (!has.has(i + 1)) this.overlay.moveTo(x + 1, y).lineTo(x + 1, y + 1);
      }
      if (cells.length) this.overlay.stroke({ color, width: 0.18, cap: "round", join: "round" });
    };
    if (this.ghost) {
      const color = this.ghost.problem ? 0xff5a3c : 0x9be36b;
      paint(this.ghost.path, color, 0.25);
      paint(this.ghost.cells, color, 0.34);
      outline(this.ghost.cells, this.ghost.problem ? 0xffb09c : 0xe2ffc4);
      this.overlay.circle(this.ghost.x + 0.5, this.ghost.y + 0.5, 0.4).fill(color);
    }
    const room = this.room ? colony.rooms.get(this.room) : undefined;
    if (room) {
      paint(room.cells, 0xfff1c4, 0.12);
      outline(room.cells, 0xffe7a8);
    }
  }

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const { colony } = this.game;
    const elapsed = this.last ? now - this.last : 0;
    const n = this.clock.advance(elapsed);
    this.pictureMs += Math.min(100, elapsed) * Math.min(2, this.clock.speed);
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
        this.toPaint.push({ x, y });
      }
      if (e.type === "dug" || e.type === "revealed") this.fog.update(e.x0, e.y0, e.x1, e.y1);
      this.onEvent?.(e);
    }
    // 한 프레임에 한 곳씩만 구워 배속에서도 끊기지 않게 한다.
    const spot = this.toPaint.shift();
    if (spot) this.terrain.patch(spot.x, spot.y, spot.x, spot.y);
    if (this.looks !== colony.rooms.revision) {
      this.looks = colony.rooms.revision;
      this.terrain.setRooms(colony.rooms.done);
    }
    this.surface.update(now);
    this.surface.weather(colony.winter, this.pictureMs);
    this.things.update();
    this.items.update();
    const stand = queenStand(this.game.world.grid, colony.queen);
    this.ants.draw(colony.ants, colony.queen, stand, this.clock.alpha, this.pictureMs);
    this.glow.update(stand.x, stand.y - 1.2);
    const i = this.selected ? colony.ants.indexOf(this.selected) : -1;
    this.ring.visible = i >= 0;
    if (i >= 0) this.ring.position.copyFrom(this.ants.at(i));
    if (now - this.reported > 250) {
      this.report();
    }
    this.labels.update(this.camera.zoom);
    this.tags.update(this.camera.zoom, (k) => this.ants.at(k));
    this.app.render();
  };
}
