import type { Game } from "../sim/game";
import { fromSave } from "./format";
import { readSave, setAside } from "./store";

export interface Loaded {
  game: Game;
  savedAt: number;
  /** 최신본을 읽지 못해 백업으로 되돌렸다 */
  recovered: boolean;
}
const open = (raw: unknown): { game: Game; savedAt: number } => ({
  game: fromSave(raw),
  savedAt: Number((raw as { savedAt?: number }).savedAt) || Date.now(),
});

/** 최신본을 읽고, 안 되면 백업을 읽는다. 저장본이 없으면 undefined, 둘 다 못 읽으면 오류 */
export async function loadGame(): Promise<Loaded | undefined> {
  const raw = await readSave("current");
  const backup = async () => {
    const old = await readSave("previous");
    return old === undefined ? undefined : open(old);
  };
  if (raw === undefined) {
    const old = await backup();
    return old && { ...old, recovered: true };
  }
  try {
    return { ...open(raw), recovered: false };
  } catch (reason) {
    const old = await backup().catch(() => undefined);
    if (!old) throw reason;
    await setAside();
    return { ...old, recovered: true };
  }
}
