import { Container, Text } from "pixi.js";
import type { Colony } from "../sim/colony";
import type { Room } from "../sim/rooms";
import { ROOM_NAMES } from "../config/names";

/** 방 이름표. 확대해도 글자 크기는 그대로다. */
export class RoomLabels {
  readonly view = new Container();
  private tags: { room: Room; text: Text }[] = [];
  private drawn = -1;
  constructor(private readonly colony: Colony) {}

  update(zoom: number): void {
    const { rooms } = this.colony;
    if (this.drawn !== rooms.revision) {
      this.drawn = rooms.revision;
      this.view.removeChildren().forEach((c) => c.destroy());
      this.tags = rooms.all
        .filter((r) => r.state !== "planned")
        .map((room) => {
          const name = ROOM_NAMES[room.kind] + (room.level > 1 ? ` ${room.level}단계` : "") + (room.state === "digging" ? " 공사 중" : "");
          const text = new Text({
            text: name,
            anchor: { x: 0.5, y: 1 },
            style: { fontFamily: "Noto Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: 12, fontWeight: "700", fill: 0xfff1d2, stroke: { color: 0x2a170c, width: 3 } },
          });
          text.alpha = room.state === "digging" ? 0.75 : 1;
          text.position.set(room.x + 0.5, room.y - room.h - 0.3);
          this.view.addChild(text);
          return { room, text };
        });
    }
    this.view.visible = zoom > 7;
    for (const { text } of this.tags) text.scale.set(1 / zoom);
  }

  /** 누른 자리의 이름표가 가리키는 방 번호. 없으면 0 */
  hit(x: number, y: number, zoom: number): number {
    if (!this.view.visible) return 0;
    for (const { room, text } of this.tags) {
      const w = Math.max(44, text.width * zoom) / zoom / 2;
      const h = 30 / zoom;
      if (Math.abs(x - text.x) < w && y > text.y - h * 0.8 && y < text.y + h * 0.3) return room.id;
    }
    return 0;
  }
}
