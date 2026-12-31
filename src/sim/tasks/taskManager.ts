export type TaskType = "dig" | "forage" | "haul" | "explore" | "feed" | "move";

export interface Task {
  id: number;
  type: TaskType;
  /** dig·explore는 칸 번호, forage는 먹이 번호, haul은 짐 번호, feed·move는 새끼 번호 */
  target: number;
  /** 작업하는 개미가 서는 칸 */
  stand: number;
  priority: number;
  maxAssignees: number;
  assigned: number[];
  /** 0~1 */
  progress: number;
  /** 이 틱 전에는 배정하지 않는다. */
  retryAt: number;
}
/** 지금 필요한 일. 매번 새로 계산해 넘기면 관리자가 기존 작업과 맞춘다. */
export type Wanted = Pick<Task, "type" | "target" | "stand" | "priority" | "maxAssignees">;
export type TaskStatus = "AVAILABLE" | "ASSIGNED" | "WAITING";

const key = (t: Pick<Task, "type" | "target">) => `${t.type}:${t.target}`;

/** 작업의 유일한 목록. 같은 대상의 작업은 하나만 있으므로 중복 배정이 생기지 않는다. */
export class TaskManager {
  private readonly byId = new Map<number, Task>();
  private readonly byKey = new Map<string, Task>();
  constructor(
    tasks: Task[] = [],
    public nextId = 1,
  ) {
    for (const t of tasks) this.add({ ...t, assigned: [...t.assigned] });
  }

  get all(): Task[] {
    return [...this.byId.values()];
  }
  get(id: number): Task | undefined {
    return this.byId.get(id);
  }

  find(type: TaskType, target: number): Task | undefined {
    return this.byKey.get(key({ type, target }));
  }

  /** 필요한 일과 목록을 맞춘다. 사라진 작업에 배정된 개미 번호를 돌려준다. */
  sync(wanted: Wanted[]): number[] {
    const keep = new Set<string>();
    for (const w of wanted) {
      const k = key(w);
      keep.add(k);
      const t = this.byKey.get(k);
      if (!t) this.add({ ...w, id: this.nextId++, assigned: [], progress: 0, retryAt: 0 });
      else {
        t.priority = w.priority;
        t.maxAssignees = Math.max(w.maxAssignees, t.assigned.length);
        if (t.assigned.length === 0) t.stand = w.stand;
      }
    }
    const released: number[] = [];
    for (const t of this.all)
      if (!keep.has(key(t))) {
        released.push(...t.assigned);
        this.remove(t);
      }
    return released;
  }

  /** 배정할 수 있는 작업을 급한 순서로. 이미 사람이 많은 작업은 뒤로 미룬다. */
  open(tick: number): Task[] {
    const score = (t: Task) => t.priority * (1 - (0.6 * t.assigned.length) / t.maxAssignees);
    return this.all
      .filter((t) => t.assigned.length < t.maxAssignees && t.retryAt <= tick)
      .sort((a, b) => score(b) - score(a) || a.id - b.id);
  }
  assign(t: Task, antId: number): void {
    if (t.assigned.includes(antId) || t.assigned.length >= t.maxAssignees) throw new Error("작업이 중복 배정되었습니다.");
    t.assigned.push(antId);
  }
  /** 개미가 작업에서 빠진다. retryAt을 주면 그때까지 쉬었다가 다시 배정된다. */
  release(id: number, antId: number, retryAt = 0): void {
    const t = this.byId.get(id);
    if (!t) return;
    t.assigned = t.assigned.filter((a) => a !== antId);
    t.retryAt = Math.max(t.retryAt, retryAt);
  }
  complete(id: number): void {
    const t = this.byId.get(id);
    if (t) this.remove(t);
  }
  statusOf(t: Task, tick: number): TaskStatus {
    return t.assigned.length ? "ASSIGNED" : t.retryAt > tick ? "WAITING" : "AVAILABLE";
  }

  private add(t: Task): void {
    this.byId.set(t.id, t);
    this.byKey.set(key(t), t);
  }
  private remove(t: Task): void {
    this.byId.delete(t.id);
    this.byKey.delete(key(t));
  }
}
