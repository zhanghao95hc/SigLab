export type Update<T> = T | ((prior: T) => T);
export function createSessionStore() {
  const values = new Map<string, unknown>(), listeners = new Map<string, Set<() => void>>();
  return {
    get<T>(key: string, initial: T | (() => T)): T {
      if (!values.has(key)) values.set(key, typeof initial === 'function' ? (initial as () => T)() : initial);
      return values.get(key) as T;
    },
    set<T>(key: string, update: Update<T>) {
      const prior = values.get(key) as T, next = typeof update === 'function' ? (update as (v: T) => T)(prior) : update;
      if (Object.is(prior, next)) return;
      values.set(key, next); listeners.get(key)?.forEach(fn => fn());
    },
    subscribe(key: string, fn: () => void) {
      const set = listeners.get(key) ?? new Set<() => void>(); set.add(fn); listeners.set(key, set);
      return () => { set.delete(fn); if (!set.size) listeners.delete(key); };
    },
    clear() { values.clear(); listeners.forEach(set => set.forEach(fn => fn())); },
  };
}
