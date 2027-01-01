const NAME = "ant-kingdom-play";

/**
 * 이 탭이 왕국을 맡는다. 이미 다른 탭이 맡고 있으면 false.
 * steal이면 빼앗아 오고, 빼앗긴 탭에서는 onLost가 불린다.
 */
export function claim(steal: boolean, onLost: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    // 잠금을 쓸 수 없는 브라우저에서는 막지 않는다.
    if (!navigator.locks) return resolve(true);
    let held = false;
    const hold = (lock: Lock | null) => {
      held = lock !== null;
      resolve(held);
      // 탭이 닫힐 때까지 놓지 않는다.
      return held ? new Promise<void>(() => {}) : undefined;
    };
    try {
      navigator.locks.request(NAME, steal ? { steal: true } : { ifAvailable: true }, hold).catch(() => (held ? onLost() : resolve(true)));
    } catch {
      resolve(true);
    }
  });
}
