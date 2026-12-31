import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { GameView } from "../app/gameView";
import { paintMinimap } from "../render/minimap";
import type { World } from "../sim/world/world";

/** version이 바뀌면 지도를 다시 그린다. 누르거나 끌면 그 위치로 화면을 옮긴다. */
export function Minimap({ world, view, version }: { world: World; view: GameView; version: number }) {
  const { grid, start } = world;
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [large, setLarge] = useState(false);

  useEffect(() => paintMinimap(canvas.current!.getContext("2d")!, grid), [grid, version]);
  useEffect(() => {
    // 카메라는 매 프레임 바뀔 수 있어 React 상태를 거치지 않고 바로 옮긴다.
    const move = () => {
      const b = view.camera.bounds;
      const x0 = Math.max(0, b.x);
      const y0 = Math.max(0, b.y);
      Object.assign(frame.current!.style, {
        left: `${(x0 / grid.width) * 100}%`,
        top: `${(y0 / grid.height) * 100}%`,
        width: `${((Math.min(grid.width, b.x + b.w) - x0) / grid.width) * 100}%`,
        height: `${((Math.min(grid.height, b.y + b.h) - y0) / grid.height) * 100}%`,
      });
    };
    move();
    view.camera.onChange = move;
    return () => {
      view.camera.onChange = undefined;
    };
  }, [view, grid]);

  const go = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    view.camera.centerOn(((e.clientX - r.left) / r.width) * grid.width, ((e.clientY - r.top) / r.height) * grid.height);
  };
  return (
    <aside className={large ? "minimap large" : "minimap"}>
      <div className="map" role="img" aria-label="미니맵. 누르면 그 위치로 이동" onPointerDown={go} onPointerMove={go}>
        <canvas ref={canvas} width={grid.width} height={grid.height} />
        <i style={{ left: `${(start.x / grid.width) * 100}%`, top: `${(start.y / grid.height) * 100}%` }} />
        <div ref={frame} className="frame" />
      </div>
      <div className="tools">
        <button aria-label="화면 확대" onClick={() => view.camera.zoomBy(1.4)}>
          +
        </button>
        <button aria-label="화면 축소" onClick={() => view.camera.zoomBy(1 / 1.4)}>
          −
        </button>
        <button aria-label={large ? "미니맵 작게" : "미니맵 크게"} onClick={() => setLarge(!large)}>
          {large ? "작게" : "크게"}
        </button>
      </div>
    </aside>
  );
}
