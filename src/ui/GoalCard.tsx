import { SEASON } from "../config/season";
import type { Colony } from "../sim/colony";
import { type Entry, goalsAt } from "../sim/story";
import { Icon } from "./Icon";
import { goalText, hintText, nth, rewardText, timeText } from "./words";

/** 키우기 목표와 계절. 목표를 누르면 왕국 이야기가, 급한 계절을 누르면 운영이 열린다. */
export function GoalCard({ colony, onStory, onPolicy }: { colony: Colony; onStory: () => void; onPolicy: () => void }) {
  const { growth } = goalsAt(colony.goals);
  const have = growth ? Math.min(growth.need, colony.goalProgress(growth)) : 0;
  return (
    <div className="goals">
      {growth && (
        <button className="goal" onClick={onStory} aria-label={`목표: ${goalText(growth)}`}>
          <span>
            {goalText(growth)}
            {growth.need > 1 && (
              <b>
                {" "}
                {have}/{growth.need}
              </b>
            )}
          </span>
          <small>{hintText(growth)}</small>
          <i style={{ width: `${(100 * have) / growth.need}%` }} />
        </button>
      )}
      {SEASON.on && colony.opened && <Season colony={colony} onStory={onStory} onPolicy={onPolicy} />}
    </div>
  );
}

function Season({ colony, onStory, onPolicy }: { colony: Colony; onStory: () => void; onPolicy: () => void }) {
  const { bounty, lean } = colony.season;
  const { winter, left, need } = colony.seasonInfo();
  const near = winter || left <= SEASON.warn;
  const short = near && colony.stock.food < need;
  const [title, detail] = near
    ? [
        `${winter ? "겨울" : "겨울까지"} ${timeText(left)} · 비축 ${colony.stock.food}/${need}`,
        !short ? `이대로면 봄에 알을 ${SEASON.bounty.laying}배 빨리 낳습니다` : winter ? `바닥나면 봄에 ${SEASON.lean.ticks / 1200}분간 알을 못 낳습니다` : "운영 › 식량 우선, 저장실 짓기",
      ]
    : bounty
      ? [`풍요로운 봄 ${timeText(bounty)}`, `알을 ${SEASON.bounty.laying}배 빨리 낳습니다`]
      : lean
        ? [`배고픈 봄 ${timeText(lean)}`, "기운을 차릴 때까지 알을 낳지 않습니다"]
        : [`겨울까지 ${timeText(left)}`, `다음 목표: ${goalText(goalsAt(colony.goals).winter)}`];
  return (
    <button className={`season ${short || (!near && lean) ? "short" : ""} ${!near && bounty ? "spring" : ""}`} onClick={short && !winter ? onPolicy : onStory}>
      <span>
        <Icon name={bounty && !near ? "leaf" : "snow"} size={15} /> {title}
      </span>
      <small>{detail}</small>
    </button>
  );
}

/** 막 지나온 겨울의 결과 */
export function SpringCard({ entry, onClose }: { entry: Extract<Entry, { kind: "thaw" }>; onClose: () => void }) {
  return (
    <button className={`result ${entry.empty ? "lean" : ""}`} onClick={onClose}>
      <b>
        {nth(entry.nth)} 겨울을 넘겼습니다 · {entry.empty ? "배고픈 봄" : "풍요로운 봄"}
      </b>
      <span>
        먹이 {entry.eaten} 사용, 떠난 개미 {entry.lost}마리
      </span>
      <small>
        {entry.empty
          ? `먹이가 바닥나 ${SEASON.lean.ticks / 1200}분 동안 알을 낳지 못합니다. 다음에는 저장실을 더 지어 두세요`
          : `비축이 충분해 ${SEASON.bounty.ticks / 1200}분 동안 알을 ${SEASON.bounty.laying}배 빨리 낳습니다`}
      </small>
    </button>
  );
}

/** 이룰 목표와 방법, 보상 */
export function NextGoals({ colony }: { colony: Colony }) {
  const { growth, winter } = colony.goals;
  const now = goalsAt(colony.goals);
  const next = goalsAt({ growth: growth + 1, winter: winter + 1 });
  return (
    <ol className="next">
      {[now.growth, now.winter, next.growth, next.winter].map(
        (goal, k) =>
          goal && (
            <li key={k} className={k < 2 ? "now" : undefined}>
              <span>
                {goalText(goal)}
                <small>{hintText(goal)}</small>
              </span>
              <small>{rewardText(goal)}</small>
            </li>
          ),
      )}
    </ol>
  );
}
