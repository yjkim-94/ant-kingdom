import { TIME } from "../config/build";
import { M0 } from "../config/m0";
import type { Game } from "../sim/game";

/** 자리를 비운 시간만큼 왕국에 흐르게 할 틱. 시계가 거꾸로 갔으면 0 */
export function offlineTicks(awayMs: number): number {
  const { rate, maxHours, minMinutes } = TIME.offline;
  if (!(awayMs >= minMinutes * 60_000)) return 0;
  return Math.floor((Math.min(awayMs, maxHours * 3_600_000) / 1000) * rate * M0.tickRate);
}

export interface Report {
  minutes: number;
  ants: number;
  food: number;
  rooms: number;
  born: number;
  lost: number;
}

/** 이어진 두 보고를 하나로 합친다. */
export const join = (a: Report, b: Report): Report => ({
  minutes: a.minutes + b.minutes,
  ants: a.ants + b.ants,
  food: a.food + b.food,
  rooms: a.rooms + b.rooms,
  born: a.born + b.born,
  lost: a.lost + b.lost,
});

/**
 * 같은 시뮬레이션을 빠르게 돌려 따라잡는다. 따로 만든 공식이 없으므로 결과가 직접 지켜본 것과 같다.
 * 화면이 멈추지 않게 잘게 나누고, stop이 true를 돌려주면 거기서 끝낸다.
 */
export async function catchUp(game: Game, ticks: number, onProgress: (share: number) => void, stop: () => boolean): Promise<Report> {
  const { colony } = game;
  const before = { ants: colony.ants.count, food: colony.stock.food, rooms: colony.rooms.done.length, born: colony.stats.hatched, lost: colony.stats.died };
  // 준비할 수 없는 동안 겨울이 지나가 버리지 않게 계절을 멈춘다.
  colony.away = true;
  let done = 0;
  while (done < ticks && !stop()) {
    const until = performance.now() + 24;
    while (done < ticks && performance.now() < until) {
      game.step();
      done++;
    }
    game.takeEvents(); // 지나간 일은 알리지 않는다
    onProgress(done / ticks);
    await new Promise((r) => setTimeout(r));
  }
  colony.away = false;
  return {
    minutes: done / M0.tickRate / 60,
    ants: colony.ants.count - before.ants,
    food: colony.stock.food - before.food,
    rooms: colony.rooms.done.length - before.rooms,
    born: colony.stats.hatched - before.born,
    lost: colony.stats.died - before.lost,
  };
}
