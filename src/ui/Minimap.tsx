import { type PointerEvent, useEffect, useRef, useState } from "react";
import type { GameView } from "../app/gameView";
import { queenStand } from "../render/field";
import { paintMinimap } from "../render/minimap";
import type { Game } from "../sim/game";
import { Icon } from "./Icon";

/** 좁은 화면에서는 작은 지도로 시작하고, 누르면 펼쳐진다. 펼친 지도를 누르거나 끌면 그 위치로 화면을 옮긴다. */
export function Minimap({ game, view, version }: { game: Game; view: GameView; version: number }) {
  const { grid } = game.world;
  const { rooms } = game.colony;
  const queen = queenStand(grid, game.colony.queen);
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(() => window.innerWidth > 600);

  useEffect(() => paintMinimap(canvas.current!.getContext("2d")!, grid, rooms), [grid, rooms, version, rooms.revision]);
  useEffect(() => {
    // 카메라는 매 프레임 바뀔 수 있어 React 상태를 거치지 않고 바로 옮긴다.
    const move = () => {
      if (!frame.current) return; // 화면을 치우는 도중에 크기가 바뀔 수 있다
      const b = view.camera.bounds;
      const x0 = Math.max(0, b.x);
      const y0 = Math.max(0, b.y);
      Object.assign(frame.current.style, {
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
    if (!open) return;
    if (e.type === "pointerdown") e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    view.camera.centerOn(((e.clientX - r.left) / r.width) * grid.width, ((e.clientY - r.top) / r.height) * grid.height);
  };
  return (
    <aside className={open ? "minimap open" : "minimap"}>
      <div className="map" role="img" aria-label={open ? "미니맵. 누르면 그 위치로 이동" : "미니맵"} onPointerDown={go} onPointerMove={go}>
        <canvas ref={canvas} width={grid.width} height={grid.height} />
        <span className="here" style={{ left: `${(queen.x / grid.width) * 100}%`, top: `${(queen.y / grid.height) * 100}%` }}>
          <Icon name="crown" size={13} />
        </span>
        <div ref={frame} className="frame" />
      </div>
      {open && (
        <div className="tools">
          <button aria-label="화면 확대" onClick={() => view.camera.zoomBy(1.4)}>
            <Icon name="plus" size={18} />
          </button>
          <button aria-label="화면 축소" onClick={() => view.camera.zoomBy(1 / 1.4)}>
            <Icon name="minus" size={18} />
          </button>
        </div>
      )}
      <button className="fold" aria-label={open ? "미니맵 접기" : "미니맵 펼치기"} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open && <Icon name="map" size={18} />}
      </button>
    </aside>
  );
}
