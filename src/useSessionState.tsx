import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { createSessionStore } from './sessionStore';
import type { Update } from './sessionStore';
import { readStored, writeStored } from './storage';

const session = createSessionStore(), Scope = createContext('course');
export function useSessionScope(){return useContext(Scope);}
export function SessionScope({ scope, children }: { scope: string; children: ReactNode }) {
  return <Scope.Provider value={scope}>{children}</Scope.Provider>;
}
// Results live outside mounted panels. An in-flight request can safely finish after navigation.
// Large SPICE vectors never enter synchronous localStorage.
export function useSessionState<T>(name: string, initial: T | (() => T)): [T, (next: Update<T>) => void] {
  const scope=useContext(Scope), key = name.startsWith('@') ? name : scope + ':' + name;
  const subscribe = useCallback((fn: () => void) => session.subscribe(key, fn), [key]);
  const value = useSyncExternalStore(subscribe, () => session.get(key, initial));
  const set = useCallback((next: Update<T>) => session.set(key, next), [key]);
  return [value, set];
}
export function useStoredSessionState<T>(name: string, storageKey: string, initial: T, validate: (raw: unknown) => T): [T, (next: Update<T>) => void] {
  const [value, set] = useSessionState(name, () => readStored(storageKey, initial, validate));
  const update = useCallback((next: Update<T>) => set(prior => {
    const value = typeof next === 'function' ? (next as (v: T) => T)(prior) : next;
    if(Object.is(value,prior))return prior;
    if(!writeStored(storageKey, value)&&typeof window!=='undefined')window.dispatchEvent(new Event('signal-lab:setting-unavailable')); return value;
  }), [set, storageKey]);
  return [value, update];
}
