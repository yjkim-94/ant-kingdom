/** 키가 작은 것부터 꺼내는 힙. 키가 같으면 값이 작은 것부터 꺼내 결과가 항상 같다. */
export class MinHeap {
  private readonly keys: number[] = [];
  private readonly values: number[] = [];
  /** 마지막으로 꺼낸 항목의 키 */
  key = 0;

  get size(): number {
    return this.keys.length;
  }
  push(key: number, value: number): void {
    let i = this.keys.push(key) - 1;
    this.values.push(value);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const last = this.keys.length - 1;
    this.swap(0, last);
    this.key = this.keys.pop()!;
    const value = this.values.pop()!;
    for (let i = 0; ; ) {
      let c = i * 2 + 1;
      if (c >= last) break;
      if (c + 1 < last && this.less(c + 1, c)) c++;
      if (!this.less(c, i)) break;
      this.swap(i, c);
      i = c;
    }
    return value;
  }
  private less(a: number, b: number): boolean {
    const d = this.keys[a]! - this.keys[b]!;
    return d < 0 || (d === 0 && this.values[a]! < this.values[b]!);
  }
  private swap(a: number, b: number): void {
    const { keys, values } = this;
    [keys[a], keys[b]] = [keys[b]!, keys[a]!];
    [values[a], values[b]] = [values[b]!, values[a]!];
  }
}
