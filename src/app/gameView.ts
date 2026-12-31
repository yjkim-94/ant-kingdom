import "pixi.js/unsafe-eval";
import { Application, Container } from "pixi.js";
import { M0 } from "../config/m0";
import { Camera } from "../render/camera";
import { FogView } from "../render/fog";
import { createSurface, TerrainView } from "../render/terrain";
import { FixedClock } from "../sim/core/clock";
import type { Game, GameEvent } from "../sim/game";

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
  private readonly clock = new FixedClock(1000 / M0.tickRate, M0.maxTicksPerFrame);
  private readonly terrain: TerrainView;
  private readonly fog: FogView;
  private readonly refreshSurface: () => void;
  private last = 0;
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
    const { back, front, refresh } = createSurface(grid);
    this.refreshSurface = refresh;
    stage.addChild(back, this.terrain.view, front, this.fog.view);
    this.camera = new Camera(app.canvas, stage, grid.width, grid.height);
    this.camera.onTap = (x, y) => game.send({ type: "digNow", x: Math.floor(x), y: Math.floor(y) });
    app.renderer.on("resize", this.onResize);
    this.camera.lookAt(start.x, start.y - 4, Math.max(30, Math.min(58, app.canvas.clientWidth / 15)));
    this.raf = requestAnimationFrame(this.loop);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.app.renderer.off("resize", this.onResize);
    this.app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
  }

  private readonly onResize = () => this.camera.apply();

  private readonly loop = (now: number): void => {
    this.raf = requestAnimationFrame(this.loop);
    const n = this.clock.advance(this.last ? now - this.last : 0);
    this.last = now;
    for (let k = 0; k < n; k++) this.game.step();
    for (const e of this.game.takeEvents()) {
      if (e.type === "dug") {
        this.terrain.patch(e.x0, e.y0, e.x1, e.y1);
        this.fog.update(e.x0, e.y0, e.x1, e.y1);
        if (e.y0 <= this.game.world.grid.surfaceY) this.refreshSurface();
      }
      this.onEvent?.(e);
    }
    this.app.render();
  };
}
