import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { notifyElementAdoption } from './observeElementWidth';

type Mode = 'closed' | 'popup' | 'embedded';
const resultPath = '/src/result-window.html';

function syncStyles(doc: Document) {
  doc.head.querySelectorAll('[data-result-style]').forEach(node => node.remove());
  for (const source of document.head.querySelectorAll('style,link[rel="stylesheet"]')) {
    const clone = source.cloneNode(true) as HTMLElement;
    clone.setAttribute('data-result-style', '');
    doc.head.appendChild(clone);
  }
}

export function useResultBrowserWindow() {
  const [host] = useState(() => document.createElement('div'));
  const [name] = useState(() => 'siglab-results-' + crypto.randomUUID());
  const [mode, setMode] = useState<Mode>('closed');
  const [blocked, setBlocked] = useState(false);
  const popup = useRef<Window | null>(null);
  const mount = useRef<HTMLDivElement>(null), parking = useRef<HTMLDivElement>(null);
  const cleanup = useRef<(() => void) | null>(null);

  // Keep the same portal, waveform cursors and calculator when changing windows.
  const moveTo = useCallback((target: HTMLElement | null) => {
    if (!target || host.parentNode === target) return;
    target.appendChild(host);
    notifyElementAdoption();
  }, [host]);

  const detach = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    const child = popup.current;
    popup.current = null;
    moveTo(parking.current);
    try { child?.close(); } catch { /* The browser may have revoked access. */ }
  }, [moveTo]);

  const close = useCallback(() => {
    detach();
    setBlocked(false);
    setMode('closed');
  }, [detach]);

  const showInline = useCallback((failed: boolean) => {
    detach();
    moveTo(mount.current);
    setBlocked(failed);
    setMode('embedded');
  }, [detach, moveTo]);

  const embed = useCallback(() => showInline(false), [showInline]);

  const open = useCallback((preferEmbedded = false) => {
    if (preferEmbedded) { embed(); return; }
    try {
      if (popup.current && !popup.current.closed) {
        popup.current.focus();
        return;
      }
      if (popup.current) detach();
      // Embedded browsers can return a live handle for about:blank without
      // presenting a tab. Wait for the final same-origin document to identify itself.
      const child = window.open(resultPath, name, 'popup=yes,width=1320,height=880,resizable=yes,scrollbars=yes');
      if (!child || child.closed) { showInline(true); return; }
      popup.current = child;
      let attached: Document | null = null;
      let wasReady = false;
      let deadline = Date.now() + 5000;
      const styles = new MutationObserver(() => {
        if (attached) syncStyles(attached);
      });
      const unloading = () => {
        styles.disconnect();
        attached = null;
        moveTo(parking.current);
        // Reloading the result page sends a fresh ready message.
        deadline = Date.now() + 5000;
      };
      const ready = (event: MessageEvent) => {
        if (event.origin !== location.origin || event.source !== child || event.data !== 'siglab-results-ready') return;
        try {
          const doc = child.document;
          if (doc.location.pathname !== resultPath || !doc.body) { showInline(true); return; }
          for (const attr of document.documentElement.attributes) {
            if (attr.name !== 'lang') doc.documentElement.setAttribute(attr.name, attr.value);
          }
          syncStyles(doc);
          styles.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true });
          child.addEventListener('pagehide', unloading, { once: true });
          attached = doc;
          doc.getElementById('result-loading')?.remove();
          moveTo(doc.body);
          wasReady = true;
          setBlocked(false);
          setMode('popup');
        } catch { showInline(true); }
      };
      window.addEventListener('message', ready);
      // A popup may silently disappear or lose its document after window.open succeeds.
      const check = window.setInterval(() => {
        try {
          if (child.closed) {
            if (wasReady) close();
            else showInline(true);
            return;
          }
          const doc = child.document;
          if (attached ? doc !== attached || !doc.body?.contains(host) : Date.now() >= deadline) {
            showInline(true);
          }
        } catch { showInline(true); }
      }, 500);
      cleanup.current = () => {
        clearInterval(check);
        window.removeEventListener('message', ready);
        styles.disconnect();
        try { child.removeEventListener('pagehide', unloading); } catch { /* Disconnected. */ }
      };
      child.focus();
    } catch { showInline(true); }
  }, [close, detach, embed, host, moveTo, name, showInline]);

  useLayoutEffect(() => {
    if (mode === 'embedded') moveTo(mount.current);
    else if (mode === 'closed') moveTo(parking.current);
  }, [mode, moveTo]);

  useEffect(() => {
    window.addEventListener('pagehide', detach);
    window.addEventListener('beforeunload', detach);
    return () => {
      window.removeEventListener('pagehide', detach);
      window.removeEventListener('beforeunload', detach);
      detach();
      host.remove();
    };
  }, [detach, host]);
  const focusMain = useCallback(() => window.focus(), []);
  return {host, mode, blocked, open, close, embed, mount, parking, focusMain};
}
