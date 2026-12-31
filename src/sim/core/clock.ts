/** 실제 경과 시간을 고정 길이 틱으로 바꾼다. 배속은 틱 길이가 아니라 횟수를 늘린다. */
export class FixedClock {
  speed = 1;
  dropped = 0;
  private acc = 0;
  constructor(
    readonly tickMs: number,
    readonly maxTicks: number,
  ) {}

  /** 이번 프레임에 실행할 틱 수 */
  advance(elapsedMs: number): number {
    this.acc += elapsedMs * this.speed;
    let n = Math.floor(this.acc / this.tickMs);
    this.acc -= n * this.tickMs;
    if (n > this.maxTicks) {
      this.dropped += n - this.maxTicks;
      n = this.maxTicks;
    }
    return n;
  }
  /** 다음 틱까지의 진행률(0~1). 렌더링 보간용 */
  get alpha(): number {
    return this.acc / this.tickMs;
  }
}
