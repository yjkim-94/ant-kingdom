import type { Colony } from "../sim/colony";
import { goalAt } from "../sim/story";
import { Icon } from "./Icon";
import { goalText, rewardText, timeText } from "./words";

/** 지금 할 일과 다가오는 겨울. 누르면 왕국 기록이 열린다. */
export function GoalCard({ colony, onOpen }: { colony: Colony; onOpen: () => void }) {
  const goal = goalAt(colony.goal);
  const have = Math.min(goal.need, colony.goalProgress());
  const season = colony.seasonInfo();
  const near = season.winter || season.left <= 6000;
  const short = colony.stock.food < season.need;
  return (
    <div className="goals">
      <button className="goal" onClick={onOpen} aria-label={`목표: ${goalText(goal)}`}>
        <span>{goalText(goal)}</span>
        {goal.need > 1 && (
          <b>
            {have}/{goal.need}
          </b>
        )}
        <i style={{ width: `${(100 * have) / goal.need}%` }} />
      </button>
      {near && (
        <div className={`season ${short ? "short" : ""}`} role="note">
          <Icon name="snow" size={15} />
          <span>
            {season.winter ? "겨울" : "겨울까지"} {timeText(season.left)}
          </span>
          <b>
            비축 {colony.stock.food} / 필요 {season.need}
          </b>
        </div>
      )}
    </div>
  );
}

/** 이룰 목표와 왕국 기록 */
export function NextGoals({ colony }: { colony: Colony }) {
  return (
    <ol className="next">
      {[0, 1, 2, 3].map((k) => {
        const goal = goalAt(colony.goal + k);
        return (
          <li key={k} className={k ? undefined : "now"}>
            <span>{goalText(goal)}</span>
            <small>{rewardText(goal)}</small>
          </li>
        );
      })}
    </ol>
  );
}
