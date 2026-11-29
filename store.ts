/** Minimal transactional document store, so billing logic can be tested without Firebase. */
export interface Tx {
  get(path: string): Promise<Record<string, any> | null>;
  /** Merge write. All gets in a transaction must come before the first set. */
  set(path: string, data: Record<string, any>): void;
}
export interface Store {
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

export function createMemoryStore(seed: Record<string, any> = {}) {
  const docs = new Map<string, any>(Object.entries(seed));
  let queue: Promise<unknown> = Promise.resolve();
  const store: Store & { docs: Map<string, any> } = {
    docs,
    run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
      const next = queue.then(async () => {
        const writes: Array<[string, any]> = [];
        const result = await fn({
          get: async (p) => {
            if (writes.length) throw new Error('read after write in transaction');
            return docs.has(p) ? structuredClone(docs.get(p)) : null;
          },
          set: (p, d) => { writes.push([p, d]); },
        });
        for (const [p, d] of writes) docs.set(p, { ...(docs.get(p) || {}), ...structuredClone(d) });
        return result;
      });
      queue = next.catch(() => {});
      return next;
    },
  };
  return store;
}
