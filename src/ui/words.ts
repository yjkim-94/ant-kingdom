import { TIME } from "../config/build";
import { ROOM_NAMES } from "../config/names";
import type { Obstacle } from "../sim/colony";
import type { GameEvent, Refusal } from "../sim/game";

export const PROBLEMS: Record<Refusal | Obstacle, string> = {
  unexplored: "아직 탐험하지 않은 곳입니다",
  rock: "암석은 팔 수 없습니다",
  root: "뿌리에 막혀 있습니다",
  water: "지하수가 고인 곳입니다",
  edge: "지도의 끝입니다",
  closed: "지표로 나갈 입구가 뚫린 뒤에 지을 수 있습니다",
  blocked: "암석이나 물, 지도 끝에 걸립니다",
  overlap: "다른 방과 겹칩니다",
  soil: "흙이 모자랍니다",
  special: "특수 자원이 모자랍니다",
  busy: "공사가 끝난 뒤에 할 수 있습니다",
  max: "더 넓힐 수 없습니다",
};

/** 알릴 만한 일의 문구. 없으면 undefined */
export function tell(e: GameEvent): string | undefined {
  switch (e.type) {
    case "refused":
      return PROBLEMS[e.reason];
    case "dug":
      return e.found ? "묻혀 있던 특수 자원을 찾았습니다" : undefined;
    case "built":
      return e.level > 1 ? `${ROOM_NAMES[e.kind]}을 ${e.level}단계로 넓혔습니다` : `${ROOM_NAMES[e.kind]}을 완성했습니다`;
    case "hatched":
      return e.first ? "첫 일꾼이 태어났습니다. 곧 지표로 나갈 입구를 뚫습니다" : undefined;
    case "died":
      return e.starved ? "먹이가 모자라 일꾼이 굶어 죽었습니다" : undefined;
    default:
      return undefined;
  }
}

/** 게임 속 날짜와 시각 */
export function clockText(tick: number): string {
  const days = tick / TIME.day + TIME.dawn;
  const minutes = Math.floor((days % 1) * 1440);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(days) + 1}일 ${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
