import { NextGoals } from "./GoalCard";
import { Icon } from "./Icon";
import { clockText, entryText } from "./words";
import { type ReactNode, useRef, useState } from "react";
import { POLICIES, type PolicyId } from "../config/policy";
import { SPECIES } from "../config/species";
import { Job } from "../sim/ants/ants";
import type { Colony } from "../sim/colony";

/** 화면 가운데에 여는 창 */
export function Sheet({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section className="report" role="dialog" aria-label={title}>
        <h1>{title}</h1>
      {onClose && (
        <button className="close" aria-label="닫기" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      )}
      {children}
      </section>
    </>
  );
}

const WORK: [string, number[]][] = [
  ["굴착", [Job.Dig]],
  ["채집", [Job.Forage]],
  ["운반", [Job.Haul, Job.Deliver]],
  ["육아", [Job.Feed, Job.Move]],
  ["탐험", [Job.Explore]],
  ["휴식", [Job.Rest]],
];

export function PolicySheet({ colony, onPick, onClose }: { colony: Colony; onPick: (p: PolicyId) => void; onClose: () => void }) {
  const { ants, policy } = colony;
  const jobs = Array.from(ants.job.subarray(0, ants.count));
  return (
    <Sheet title="왕국 운영" onClose={onClose}>
      <div className="choices" role="radiogroup" aria-label="운영 정책">
        {(Object.keys(POLICIES) as PolicyId[]).map((p) => (
          <button key={p} role="radio" aria-checked={p === policy} onClick={() => onPick(p)}>
            <b>{POLICIES[p].name}</b>
            <span>{POLICIES[p].about}</span>
          </button>
        ))}
      </div>
      <h2>지금 하는 일</h2>
      <ul className="bars">
        {WORK.map(([name, list]) => {
          const n = jobs.filter((j) => list.includes(j)).length;
          return (
            <li key={name}>
              <span>{name}</span>
              <i>
                <i style={{ width: `${(100 * n) / Math.max(1, jobs.length)}%` }} />
              </i>
              <span>{n}</span>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export function StartScreen({ onStart, onImport }: { onStart: (species: string) => void; onImport: (file: File) => void }) {
  const [pick, setPick] = useState(SPECIES[0]!.id);
  return (
    <Sheet title="개미 왕국">
      <p>여왕개미 한 마리로 시작합니다. 어떤 종족으로 왕국을 세울까요?</p>
      <div className="choices" role="radiogroup" aria-label="종족">
        {SPECIES.map((s) => (
          <button key={s.id} role="radio" aria-checked={s.id === pick} disabled={!s.ready} onClick={() => setPick(s.id)}>
            <b>{s.name}</b>
            <span>{s.ready ? s.about : `${s.about} · 나중에 추가됩니다`}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <button className="go" onClick={() => onStart(pick)}>
          시작하기
        </button>
        <ImportButton onImport={onImport} />
      </div>
    </Sheet>
  );
}

export function ImportButton({ onImport }: { onImport: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => input.current!.click()}>저장 파일 불러오기</button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="저장 파일"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onImport(file);
        }}
      />
    </>
  );
}

/** 목표, 지켜보는 개미, 왕국 기록 */
export function StorySheet({ colony, onFollow, onClose }: { colony: Colony; onFollow: (id: number) => void; onClose: () => void }) {
  const { journal, watched, names, ants } = colony;
  return (
    <Sheet title="왕국 이야기" onClose={onClose}>
      <h2>목표</h2>
      <NextGoals colony={colony} />
      {watched.size > 0 && (
        <>
          <h2>지켜보는 개미</h2>
          <div className="row names">
            {[...watched].map((id) => (
              <button key={id} onClick={() => onFollow(id)}>
                <Icon name="star" size={15} /> {names.get(id)}
                <small>{ants.trips[ants.indexOf(id)]}번 나름</small>
              </button>
            ))}
          </div>
        </>
      )}
      <h2>기록</h2>
      <ul className="journal">
        {journal
          .slice(-60)
          .reverse()
          .map((e, k) => (
            <li key={journal.length - k}>
              <time>{clockText(e.tick)}</time>
              {entryText(e)}
            </li>
          ))}
      </ul>
    </Sheet>
  );
}
