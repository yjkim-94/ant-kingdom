import { Container, Text } from "pixi.js";
import type { Colony } from "../sim/colony";

/** 지켜보는 개미를 따라다니는 이름 */
export class NameTags {
  readonly view = new Container();
  private readonly tags = new Map<number, Text>();
  constructor(private readonly colony: Colony) {}

  update(zoom: number, at: (i: number) => { x: number; y: number }): void {
    const { watched, names, ants } = this.colony;
    for (const [id, tag] of this.tags)
      if (!watched.has(id)) {
        tag.destroy();
        this.tags.delete(id);
      }
    this.view.visible = zoom > 9;
    if (!this.view.visible) return;
    for (const id of watched) {
      let tag = this.tags.get(id);
      if (!tag) {
        tag = new Text({
          text: "",
          anchor: { x: 0.5, y: 1 },
          style: { fontFamily: "Noto Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: 11, fontWeight: "700", fill: 0xffe9a8, stroke: { color: 0x2a170c, width: 3 } },
        });
        this.tags.set(id, this.view.addChild(tag));
      }
      const name = `★ ${names.get(id) ?? ""}`;
      if (tag.text !== name) tag.text = name;
      const i = ants.indexOf(id);
      if (i < 0) continue;
      const p = at(i);
      tag.position.set(p.x, p.y - 0.6);
      tag.scale.set(1 / zoom);
    }
  }
}
