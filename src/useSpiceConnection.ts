import { useCallback, useEffect, useRef, useState } from 'react';
import { readSpiceHealth } from './spiceConnection';
import type { SpiceConnection, SpiceQueue, SpiceStatus } from './spiceConnection';

export function useSpiceConnection(): SpiceConnection {
  const [status, setStatus] = useState<SpiceStatus>('checking');
  const [checking, setChecking] = useState(false);
  const [queue, setQueue] = useState<SpiceQueue>();
  const [recommendedParallelism, setRecommendedParallelism] = useState<number>();
  const last = useRef({at:0, busy:false, boostUntil:0});
  const active = useRef<AbortController | null>(null);
  const check = useCallback(async (manual = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    if (manual) setChecking(true);
    const next = await readSpiceHealth(fetch, AbortSignal.any([controller.signal, AbortSignal.timeout(3000)]));
    // Ignore a request from a cleaned-up effect, including React Strict Mode.
    if (active.current !== controller) return;
    active.current = null;
    last.current.at = Date.now();
    last.current.busy = Boolean(next.queue?.running || next.queue?.waiting);
    setStatus(next.status);
    setRecommendedParallelism(next.recommendedParallelism);
    setQueue(prior=>prior?.running===next.queue?.running && prior?.waiting===next.queue?.waiting && prior?.slots===next.queue?.slots ? prior : next.queue);
    setChecking(false);
  }, []);
  const reconnect = useCallback(() => { void check(true); }, [check]);
  useEffect(() => {
    void check(true);
    const retry = () => { if (document.visibilityState === 'visible') void check(); };
    const activity = () => { last.current.boostUntil = Date.now()+8000; };
    const timer = window.setInterval(() => {
      const {at,busy,boostUntil}=last.current, now=Date.now();
      if(busy || now<boostUntil || now-at>=10000) retry();
    }, 1000);
    window.addEventListener('signal-lab:simulation-request',activity);
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('signal-lab:simulation-request',activity);
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', retry);
      active.current?.abort();
      active.current = null;
    };
  }, [check]);
  return { status, checking, reconnect, queue, recommendedParallelism };
}
