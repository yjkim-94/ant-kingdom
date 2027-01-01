import { BUILD, TIME } from "../config/build";
import { ROOM_NAMES } from "../config/names";
import type { Cue } from "../app/sound";
import type { Goal } from "../config/goals";
import type { Entry } from "../sim/story";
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
  queen: "여왕방이 들어설 자리입니다. 조금 옆에 지어 주세요",
  watch: "지켜보는 개미는 다섯까지입니다. 한 마리를 놓아주세요",
};

/** 받침에 따라 맞는 조사를 붙인다. */
export function josa(word: string, withFinal: string, without: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return word + (code >= 0 && code < 11172 && code % 28 ? withFinal : without);
}

/** 알릴 만한 일의 문구와 소리. 없으면 undefined */
export function tell(e: GameEvent): { text?: string; cue: Cue } | undefined {
  switch (e.type) {
    case "refused":
      return { text: PROBLEMS[e.reason], cue: "warn" };
    case "dug":
      return e.found ? { cue: "found" } : undefined; // 글은 모아서 한 번에 알린다
    case "built": {
      const name = ROOM_NAMES[e.kind];
      return { text: e.level > 1 ? `${josa(name, "을", "를")} ${e.level}단계로 넓혔습니다` : `${josa(name, "이", "가")} 완성되었습니다`, cue: "done" };
    }
    case "hatched":
      return e.first ? { text: "첫 일꾼이 태어났습니다. 곧 지표로 나갈 입구를 뚫습니다", cue: "done" } : { cue: "hatch" };
    case "died":
      if (e.name) return { text: `${josa(e.name, "이", "가")} ${e.starved ? "굶주려" : "나이 들어"} 세상을 떠났습니다. 짐을 ${e.trips}번 날랐습니다`, cue: "sad" };
      return e.starved ? { text: "먹이가 모자라 일꾼이 굶어 죽었습니다", cue: "warn" } : undefined;
    case "goal":
      return { text: `목표를 이뤘습니다: ${goalText(e.goal)} (${rewardText(e.goal)})`, cue: "done" };
    case "season":
      if (e.phase === "warn") return { text: "곧 겨울입니다. 채집이 멈추니 먹이를 비축하세요", cue: "warn" };
      if (e.phase === "winter") return { text: "겨울이 왔습니다. 저장한 먹이로 버팁니다", cue: "winter" };
      return { cue: "thaw" }; // 결과는 봄 카드가 보여 준다
    case "hungry":
      return { text: "먹이가 바닥났습니다. 쉬던 개미까지 모두 채집에 나섭니다", cue: "warn" };
    default:
      return undefined;
  }
}

const ORDER = ["첫", "두", "세", "네", "다섯"];
export const nth = (n: number) => (n <= 5 ? `${ORDER[n - 1]} 번째` : `${n}번째`).replace("첫 번째", "첫");

/** 먼저 보여 줄 순서. 클수록 먼저다 */
export function rank(e: GameEvent): number {
  if (e.type === "season" || e.type === "hungry") return 4;
  if (e.type === "goal" || (e.type === "hatched" && e.first)) return 3;
  return e.type === "died" ? 2 : 1;
}

export function goalText({ kind, need }: Pick<Goal, "kind" | "need">): string {
  switch (kind) {
    case "hatch":
      return "첫 일꾼 태어나기";
    case "open":
      return "지표로 입구 뚫기";
    case "rooms":
      return need === 1 ? "첫 방 완성하기" : `방 ${need}개`;
    case "ants":
      return `개미 ${need}마리`;
    case "queen":
      return "여왕방 완성하기";
    case "winters":
      return need === 1 ? "첫 겨울 넘기기" : `겨울 ${need}번 넘기기`;
    case "explore":
      return `땅 ${need}% 탐험`;
  }
}
/** 목표를 이루는 방법 */
export function hintText({ kind, need }: Goal): string {
  switch (kind) {
    case "hatch":
      return "여왕이 알을 돌보고 있습니다";
    case "open":
      return "일꾼이 스스로 뚫습니다";
    case "rooms":
      return need === 1 ? `방 짓기 › 육아실 (흙 ${BUILD.soil})` : "방 짓기로 새 방을 늘리기";
    case "ants":
      return "육아실·휴게실 짓기, 운영 › 번식 우선";
    case "queen":
      return "운영 › 건설 우선이면 빨라집니다";
    case "winters":
      return "운영 › 식량 우선, 저장실 짓기";
    case "explore":
      return "운영 › 탐험 우선";
  }
}
export const rewardText = ({ soil, special }: Goal) => [soil && `흙 ${soil}`, special && `특수 자원 ${special}`].filter(Boolean).join(", ");

/** 기록 한 줄 */
export function entryText(e: Entry): string {
  switch (e.kind) {
    case "founded":
      return "여왕이 땅속에 자리를 잡았다";
    case "hatched":
      return `첫 일꾼 ${josa(e.name, "이", "가")} 태어났다`;
    case "opened":
      return "지표로 나가는 입구가 뚫렸다";
    case "built":
      return e.level > 1 ? `${josa(ROOM_NAMES[e.room], "을", "를")} ${e.level}단계로 넓혔다` : `${josa(ROOM_NAMES[e.room], "을", "를")} 지었다`;
    case "found":
      return `특수 자원을 ${e.count}개 찾았다`;
    case "goal":
      return `목표 달성: ${goalText({ kind: e.goal, need: e.need })}`;
    case "winter":
      return `${nth(e.nth)} 겨울이 왔다`;
    case "thaw":
      return `${nth(e.nth)} 겨울을 넘겼다. 먹이 ${e.eaten}을 쓰고 ${e.lost}마리를 떠나보냈다${e.empty ? ". 저장실이 텅 비어 배고픈 봄을 맞았다" : ". 풍요로운 봄이 왔다"}`;
    case "lost":
      return `${josa(e.name, "이", "가")} ${e.starved ? "굶주려" : "나이 들어"} 떠났다. 짐을 ${e.trips}번 날랐다`;
    case "famine":
      return "먹이가 떨어져 굶어 죽는 일꾼이 나왔다";
  }
}
export const timeText = (ticks: number) => `${Math.floor(ticks / 1200)}:${String(Math.floor((ticks % 1200) / 20)).padStart(2, "0")}`;

/** 게임 속 날짜와 시각 */
export function clockText(tick: number): string {
  const days = tick / TIME.day + TIME.dawn;
  const minutes = Math.floor((days % 1) * 1440);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(days) + 1}일 ${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
