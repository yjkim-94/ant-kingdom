const DB = "ant-kingdom";
const STORE = "saves";
/** current는 최신, previous는 얼마 전, broken은 읽지 못한 저장본 */
export type Slot = "current" | "previous" | "broken";
/** 직전 저장본은 적어도 이만큼 시간이 지난 것으로 둔다. 잘못된 상태가 곧바로 백업까지 덮지 않게 한다. */
const BACKUP_GAP = 60_000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

/** 트랜잭션이 끝나야 성공이다. 도중에 끊기면 이전 내용이 그대로 남는다. */
async function transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let value: T;
      work(tx.objectStore(STORE), (v) => {
        value = v;
      });
      tx.oncomplete = () => resolve(value);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** 저장본이 없으면 undefined */
export const readSave = (slot: Slot = "current"): Promise<unknown> =>
  transact("readonly", (store, done) => {
    const r = store.get(slot);
    r.onsuccess = () => done(r.result);
  });

const age = (save: unknown) => (save as { savedAt?: number } | undefined)?.savedAt ?? 0;

/** 최신 저장본을 바꾼다. 백업이 오래되었으면 지금까지의 최신본을 백업으로 돌린다. */
export const writeSave = (data: unknown): Promise<void> =>
  transact("readwrite", (store) => {
    const current = store.get("current");
    current.onsuccess = () => {
      const previous = store.get("previous");
      previous.onsuccess = () => {
        if (current.result && age(current.result) - age(previous.result) >= BACKUP_GAP) store.put(current.result, "previous");
        store.put(data, "current");
      };
    };
  });

/** 읽지 못한 최신본을 옆으로 치운다. 지우지 않는다. */
export const setAside = (): Promise<void> =>
  transact("readwrite", (store) => {
    const r = store.get("current");
    r.onsuccess = () => {
      if (r.result === undefined) return;
      store.put(r.result, "broken");
      store.delete("current");
    };
  });

/** 새 왕국을 시작할 때 옛 저장본을 모두 지운다. */
export const clearSaves = (): Promise<void> => transact("readwrite", (store) => void store.clear());
