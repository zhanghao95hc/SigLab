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

type SessionDraft<T> = {
  value: T;
  saved: T;
  raw: string | null;
  unreadable: boolean;
  error: string;
};

// An editor can produce incomplete values while typing. Keep those in the session
// and only replace the last readable snapshot once the whole document is valid.
export function useValidatedSessionDraft<T>(name: string, storageKey: string, initial: T, validate: (raw: unknown) => T) {
  const [draft, set] = useSessionState<SessionDraft<T>>(name, () => {
    const empty = { value: initial, saved: initial, raw: null, unreadable: false, error: '' };
    let raw: string | null;
    try { raw = localStorage.getItem(storageKey); }
    catch { return { ...empty, error: '无法读取浏览器存储，请检查浏览器设置。' }; }
    if (raw === null) return empty;
    try {
      const value = validate(JSON.parse(raw));
      return { ...empty, value, saved: value, raw };
    } catch { return { ...empty, raw, unreadable: true }; }
  });
  const save = useCallback((value: T, backUpOriginal = false) => set(previous => {
    const next = { ...previous, value, error: '' };
    try { validate(value); }
    catch (error) { return { ...next, error: error instanceof Error ? error.message : '输入无效，请检查参数。' }; }
    if (previous.unreadable && !backUpOriginal) return next;
    try {
      const raw = JSON.stringify(value);
      const current = localStorage.getItem(storageKey);
      // The hierarchy editor can already have committed this exact document.
      if (current !== previous.raw && current !== raw) {
        return { ...next, error: '其他页面已更改本地数据，请导出当前草稿后重新加载。' };
      }
      if (current !== raw) {
        if (previous.unreadable && current !== null) {
          const backupKey = storageKey + ':recovery:' + Date.now();
          if (localStorage.getItem(backupKey) !== null) return { ...next, error: '备份名称冲突，请重试。' };
          localStorage.setItem(backupKey, current);
          try { localStorage.setItem(storageKey, raw); }
          catch (error) { localStorage.removeItem(backupKey); throw error; }
        } else localStorage.setItem(storageKey, raw);
      }
      return { value, saved: value, raw, unreadable: false, error: '' };
    } catch { return { ...next, error: '无法保存，请检查浏览器存储权限和可用空间。' }; }
  }), [set, storageKey, validate]);
  return {
    ...draft, save,
    discard: () => set(previous => ({ ...previous, value: previous.saved, error: '' })),
  };
}
